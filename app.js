'use strict';
/* 家事の実績記録 — 同棲2人用。データは localStorage に保存。 */

var STORAGE_KEY = 'household-chores-v1';

var DEFAULT_CHORES = [
  { id: 'c1', name: '洗濯', points: 10 },
  { id: 'c2', name: '掃除', points: 10 },
  { id: 'c3', name: '料理', points: 15 },
  { id: 'c4', name: 'ゴミ出し', points: 5 },
  { id: 'c5', name: '食器洗い', points: 10 },
  { id: 'c6', name: '買い物', points: 10 },
  { id: 'c7', name: '風呂掃除', points: 15 },
  { id: 'c8', name: 'トイレ掃除', points: 10 }
];

function defaultState() {
  return {
    members: [
      { id: 'm1', name: '巽' },
      { id: 'm2', name: 'パートナー' }
    ],
    chores: DEFAULT_CHORES.map(function (c) { return { id: c.id, name: c.name, points: c.points }; }),
    records: []
  };
}

function uid() {
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function localDateStr(d) {
  var y = d.getFullYear();
  var m = ('0' + (d.getMonth() + 1)).slice(-2);
  var day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}

function parseDate(s) {
  var p = s.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function addDays(d, n) {
  var c = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  c.setDate(c.getDate() + n);
  return c;
}

/* ---- 純粋ロジック（Node テスト対象） ---- */

/* 期間の開始日を返す。period: today / week / month */
function periodStart(period, now) {
  var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'today') return d;
  if (period === 'week') {
    // 月曜始まり
    var dow = (d.getDay() + 6) % 7;
    return addDays(d, -dow);
  }
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/* 期間内のメンバー別合計ポイントと差を返す */
function statsFor(records, memberIds, period, now) {
  var start = localDateStr(periodStart(period, now));
  var end = localDateStr(now);
  var totals = {};
  memberIds.forEach(function (id) { totals[id] = 0; });
  var total = 0;
  records.forEach(function (r) {
    if (r.date >= start && r.date <= end && totals.hasOwnProperty(r.memberId)) {
      totals[r.memberId] += r.points;
      total += r.points;
    }
  });
  var ids = memberIds.slice(0, 2);
  return { totals: totals, total: total, diff: Math.abs((totals[ids[0]] || 0) - (totals[ids[1]] || 0)) };
}

/* 連続記録日数（どちらかが記録した日が今日または昨日から何日続いているか） */
function streakDays(records, now) {
  var dates = {};
  records.forEach(function (r) { dates[r.date] = true; });
  var cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!dates[localDateStr(cursor)]) cursor = addDays(cursor, -1);
  var n = 0;
  while (dates[localDateStr(cursor)]) { n++; cursor = addDays(cursor, -1); }
  return n;
}

/* 直近7日間の振り返り */
function weeklyReview(records, memberIds, now) {
  var days = [];
  for (var i = 6; i >= 0; i--) {
    var d = addDays(now, -i);
    days.push({ date: localDateStr(d), label: ['日', '月', '火', '水', '木', '金', '土'][d.getDay()], points: 0 });
  }
  var byDate = {};
  days.forEach(function (d) { byDate[d.date] = d; });
  var totals = {};
  memberIds.forEach(function (id) { totals[id] = 0; });
  var choreCount = {};
  records.forEach(function (r) {
    if (byDate[r.date]) {
      byDate[r.date].points += r.points;
      if (totals.hasOwnProperty(r.memberId)) totals[r.memberId] += r.points;
      choreCount[r.choreName] = (choreCount[r.choreName] || 0) + 1;
    }
  });
  var topChore = null, topN = 0;
  Object.keys(choreCount).forEach(function (name) {
    if (choreCount[name] > topN) { topN = choreCount[name]; topChore = name; }
  });
  var max = 0;
  days.forEach(function (d) { if (d.points > max) max = d.points; });
  return { days: days, totals: totals, topChore: topChore, topCount: topN, max: max };
}

/* ---- 保存 ---- */
var storage = (typeof localStorage !== 'undefined') ? localStorage : null;

function loadState() {
  if (!storage) return defaultState();
  try {
    var raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    var s = JSON.parse(raw);
    if (!s.members || !s.chores || !Array.isArray(s.records)) return defaultState();
    return s;
  } catch (e) {
    return defaultState();
  }
}

function saveState(state) {
  if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/* ---- ブラウザ UI ---- */
if (typeof document !== 'undefined') {
  var state = loadState();
  var selectedMember = state.members[0] ? state.members[0].id : null;
  var currentPeriod = 'today';
  var lastRecordId = null;
  var toastTimer = null;
  var editingRecordId = null;

  function $(id) { return document.getElementById(id); }

  function memberName(id) {
    var m = state.members.filter(function (x) { return x.id === id; })[0];
    return m ? m.name : '（削除済み）';
  }

  function renderMembers() {
    var picker = $('memberPicker');
    picker.innerHTML = '';
    state.members.forEach(function (m) {
      var b = document.createElement('button');
      b.className = 'member-btn' + (m.id === selectedMember ? ' active' : '');
      b.textContent = m.name;
      b.onclick = function () { selectedMember = m.id; renderAll(); };
      picker.appendChild(b);
    });
  }

  function renderChores() {
    var grid = $('choreGrid');
    grid.innerHTML = '';
    state.chores.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'chore-btn';
      b.innerHTML = '';
      var name = document.createElement('span');
      name.textContent = c.name;
      var pt = document.createElement('small');
      pt.textContent = c.points + 'pt';
      b.appendChild(name);
      b.appendChild(pt);
      b.onclick = function () { recordChore(c); };
      grid.appendChild(b);
    });
  }

  function renderStats() {
    var ids = state.members.map(function (m) { return m.id; });
    var s = statsFor(state.records, ids, currentPeriod, new Date());
    var area = $('statsArea');
    var periodLabel = currentPeriod === 'today' ? '今日' : currentPeriod === 'week' ? '今週' : '今月';
    var html = '<p class="hint">' + periodLabel + 'の合計：' + s.total + 'pt</p>';
    state.members.forEach(function (m) {
      html += '<div class="stat-row"><span>' + escapeHtml(m.name) + '</span><span class="pts">' + (s.totals[m.id] || 0) + 'pt</span></div>';
    });
    if (state.members.length === 2) {
      var a = s.totals[state.members[0].id] || 0;
      var b = s.totals[state.members[1].id] || 0;
      var pa = s.total ? Math.round(a / s.total * 100) : 50;
      html += '<div class="bar-wrap"><div class="bar-a" style="width:' + pa + '%"></div><div class="bar-b" style="width:' + (100 - pa) + '%"></div></div>';
      html += '<div class="bar-legend"><span><span class="dot dot-a"></span>' + escapeHtml(state.members[0].name) + ' ' + pa + '%</span><span><span class="dot dot-b"></span>' + escapeHtml(state.members[1].name) + ' ' + (100 - pa) + '%</span></div>';
      if (s.diff > 0) {
        var leader = a > b ? state.members[0].name : state.members[1].name;
        html += '<p class="diff">' + escapeHtml(leader) + 'が ' + s.diff + 'pt 多いです。</p>';
      } else if (s.total > 0) {
        html += '<p class="diff">ちょうど半分ずつです。バランス良好！</p>';
      }
    }
    area.innerHTML = html;
    $('streakDays').textContent = String(streakDays(state.records, new Date()));
  }

  function renderWeekly() {
    var ids = state.members.map(function (m) { return m.id; });
    var w = weeklyReview(state.records, ids, new Date());
    var el = $('weeklyReview');
    var html = '';
    w.days.forEach(function (d) {
      var pct = w.max ? Math.round(d.points / w.max * 100) : 0;
      html += '<div class="day-bar"><span class="label">' + d.label + '</span><div class="track"><div class="fill" style="width:' + pct + '%"></div></div><span>' + d.points + 'pt</span></div>';
    });
    if (state.members.length === 2) {
      var a = w.totals[state.members[0].id] || 0;
      var b = w.totals[state.members[1].id] || 0;
      html += '<p class="hint">この7日間：' + escapeHtml(state.members[0].name) + ' ' + a + 'pt ／ ' + escapeHtml(state.members[1].name) + ' ' + b + 'pt</p>';
    }
    if (w.topChore) html += '<p class="hint">今週いちばんやった家事：' + escapeHtml(w.topChore) + '（' + w.topCount + '回）</p>';
    el.innerHTML = html;
  }

  function renderHistory() {
    var filter = $('historyFilter').value;
    var list = $('historyList');
    var sorted = state.records.slice().sort(function (a, b) {
      return (b.date + b.ts).localeCompare(a.date + a.ts);
    }).filter(function (r) { return filter === 'all' || r.memberId === filter; });
    var html = '';
    if (!sorted.length) {
      html = '<li class="empty">まだ記録がありません。</li>';
    } else {
      var lastDate = '';
      sorted.forEach(function (r) {
        if (r.date !== lastDate) {
          lastDate = r.date;
          var d = parseDate(r.date);
          html += '<li class="history-date">' + d.getMonth() + '月' + d.getDate() + '日（' + ['日', '月', '火', '水', '木', '金', '土'][d.getDay()] + '）</li>';
        }
        html += '<li><span>' + escapeHtml(memberName(r.memberId)) + '・' + escapeHtml(r.choreName) + '</span><span><span class="pts">' + r.points + 'pt</span> <button class="edit-link" data-id="' + r.id + '">編集</button></span></li>';
      });
    }
    list.innerHTML = html;
    list.querySelectorAll('.edit-link').forEach(function (btn) {
      btn.onclick = function () { openEdit(btn.getAttribute('data-id')); };
    });
  }

  function renderFilter() {
    var sel = $('historyFilter');
    var cur = sel.value || 'all';
    sel.innerHTML = '<option value="all">全員</option>';
    state.members.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.name;
      sel.appendChild(o);
    });
    sel.value = cur;
  }

  function renderSettings() {
    var me = $('memberEditor');
    me.innerHTML = '';
    state.members.forEach(function (m, i) {
      var row = document.createElement('div');
      row.className = 'editor-row';
      var input = document.createElement('input');
      input.type = 'text';
      input.value = m.name;
      input.maxLength = 20;
      input.setAttribute('aria-label', 'メンバー' + (i + 1) + 'の名前');
      input.onchange = function () {
        var v = input.value.trim();
        if (v) { m.name = v; saveState(state); renderAll(); }
      };
      row.appendChild(input);
      me.appendChild(row);
    });
    var ce = $('choreEditor');
    ce.innerHTML = '';
    state.chores.forEach(function (c) {
      var row = document.createElement('div');
      row.className = 'editor-row';
      var name = document.createElement('input');
      name.type = 'text';
      name.value = c.name;
      name.maxLength = 20;
      name.onchange = function () {
        var v = name.value.trim();
        if (v) { c.name = v; saveState(state); renderAll(); }
      };
      var pts = document.createElement('input');
      pts.type = 'number';
      pts.min = '0'; pts.max = '999';
      pts.value = String(c.points);
      pts.onchange = function () {
        var v = Math.max(0, Math.min(999, parseInt(pts.value, 10) || 0));
        c.points = v; pts.value = String(v);
        saveState(state); renderAll();
      };
      var del = document.createElement('button');
      del.className = 'btn';
      del.textContent = '削除';
      del.onclick = function () {
        if (state.chores.length <= 1) { alert('家事は1つ以上必要です。'); return; }
        state.chores = state.chores.filter(function (x) { return x.id !== c.id; });
        saveState(state); renderAll();
      };
      row.appendChild(name);
      row.appendChild(pts);
      row.appendChild(del);
      ce.appendChild(row);
    });
  }

  function renderAll() {
    renderMembers();
    renderChores();
    renderStats();
    renderWeekly();
    renderFilter();
    renderHistory();
    renderSettings();
  }

  function recordChore(chore) {
    if (!selectedMember) return;
    var rec = {
      id: uid(),
      memberId: selectedMember,
      choreId: chore.id,
      choreName: chore.name,
      points: chore.points,
      date: localDateStr(new Date()),
      ts: new Date().toISOString()
    };
    state.records.push(rec);
    lastRecordId = rec.id;
    saveState(state);
    renderAll();
    showToast(memberName(rec.memberId) + 'の「' + rec.choreName + '」' + rec.points + 'pt を記録しました', true);
  }

  function showToast(text, withUndo) {
    var t = $('toast');
    t.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = text;
    t.appendChild(span);
    if (withUndo) {
      var b = document.createElement('button');
      b.textContent = '取り消し';
      b.onclick = function () {
        if (lastRecordId) {
          state.records = state.records.filter(function (r) { return r.id !== lastRecordId; });
          lastRecordId = null;
          saveState(state);
          renderAll();
        }
        hideToast();
      };
      t.appendChild(b);
    }
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4000);
  }

  function hideToast() { $('toast').hidden = true; }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function openEdit(recordId) {
    var r = state.records.filter(function (x) { return x.id === recordId; })[0];
    if (!r) return;
    editingRecordId = recordId;
    var ms = $('editMember');
    ms.innerHTML = '';
    state.members.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id; o.textContent = m.name;
      ms.appendChild(o);
    });
    ms.value = r.memberId;
    var cs = $('editChore');
    cs.innerHTML = '';
    state.chores.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c.id; o.textContent = c.name + '（' + c.points + 'pt）';
      cs.appendChild(o);
    });
    cs.value = r.choreId;
    $('editDate').value = r.date;
    $('editModal').hidden = false;
  }

  document.querySelectorAll('.period-tab').forEach(function (tab) {
    tab.onclick = function () {
      currentPeriod = tab.getAttribute('data-period');
      document.querySelectorAll('.period-tab').forEach(function (t) { t.classList.toggle('active', t === tab); });
      renderStats();
    };
  });

  $('historyFilter').onchange = renderHistory;

  $('settingsBtn').onclick = function () { renderSettings(); $('settingsModal').hidden = false; };
  $('closeSettingsBtn').onclick = function () { $('settingsModal').hidden = true; };
  $('settingsModal').addEventListener('click', function (e) { if (e.target === $('settingsModal')) $('settingsModal').hidden = true; });
  $('editModal').addEventListener('click', function (e) { if (e.target === $('editModal')) $('editModal').hidden = true; });

  $('addChoreBtn').onclick = function () {
    var name = $('newChoreName').value.trim();
    var pts = Math.max(0, Math.min(999, parseInt($('newChorePoints').value, 10) || 0));
    if (!name) { alert('家事の名前を入れてください。'); return; }
    state.chores.push({ id: uid(), name: name, points: pts });
    $('newChoreName').value = '';
    $('newChorePoints').value = '10';
    saveState(state);
    renderAll();
  };

  $('resetDataBtn').onclick = function () {
    if (!confirm('記録・メンバー・家事をすべて消して初期状態に戻します。よろしいですか？')) return;
    state = defaultState();
    selectedMember = state.members[0].id;
    saveState(state);
    renderAll();
    $('settingsModal').hidden = true;
    showToast('データを初期化しました', false);
  };

  $('cancelEditBtn').onclick = function () { $('editModal').hidden = true; };

  $('saveEditBtn').onclick = function () {
    var r = state.records.filter(function (x) { return x.id === editingRecordId; })[0];
    if (!r) { $('editModal').hidden = true; return; }
    var chore = state.chores.filter(function (c) { return c.id === $('editChore').value; })[0];
    r.memberId = $('editMember').value;
    r.date = $('editDate').value || r.date;
    if (chore) { r.choreId = chore.id; r.choreName = chore.name; r.points = chore.points; }
    saveState(state);
    renderAll();
    $('editModal').hidden = true;
    showToast('記録を更新しました', false);
  };

  $('deleteRecordBtn').onclick = function () {
    if (!confirm('この記録を削除しますか？')) return;
    state.records = state.records.filter(function (x) { return x.id !== editingRecordId; });
    saveState(state);
    renderAll();
    $('editModal').hidden = true;
    showToast('記録を削除しました', false);
  };

  renderAll();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    defaultState: defaultState,
    statsFor: statsFor,
    streakDays: streakDays,
    weeklyReview: weeklyReview,
    periodStart: periodStart,
    localDateStr: localDateStr,
    STORAGE_KEY: STORAGE_KEY
  };
}
