'use strict';
// ロジックテスト: node test.js
var assert = require('assert');
var lib = require('./app.js');

function d(y, m, day, h) { return new Date(y, m - 1, day, h || 12, 0, 0); }

// --- 記録→合計反映 ---
var now = d(2026, 12, 14); // 月曜
var records = [
  { memberId: 'm1', choreName: '料理', points: 15, date: '2026-12-14' },
  { memberId: 'm1', choreName: '洗濯', points: 10, date: '2026-12-14' },
  { memberId: 'm2', choreName: '掃除', points: 10, date: '2026-12-14' },
  { memberId: 'm2', choreName: '料理', points: 15, date: '2026-12-13' }, // 昨日（今週・今月には入る）
  { memberId: 'm1', choreName: '料理', points: 15, date: '2026-12-01' }  // 今月のみ
];
var today = lib.statsFor(records, ['m1', 'm2'], 'today', now);
assert.strictEqual(today.totals.m1, 25, '今日の巽は25pt');
assert.strictEqual(today.totals.m2, 10, '今日のパートナーは10pt');
assert.strictEqual(today.diff, 15);
var week = lib.statsFor(records, ['m1', 'm2'], 'week', now);
assert.strictEqual(week.totals.m1, 25, '今週の巽は25pt（12/1は先週）');
assert.strictEqual(week.totals.m2, 10, '今週のパートナーは10pt（12/13は日曜＝先週）');
assert.strictEqual(week.diff, 15);
var month = lib.statsFor(records, ['m1', 'm2'], 'month', now);
assert.strictEqual(month.totals.m1, 40, '今月の巽は40pt');
assert.strictEqual(month.totals.m2, 25, '今月のパートナーは25pt');
console.log('ok: 記録→合計反映（今日/今週/今月）');

// --- 連続記録日数 ---
assert.strictEqual(lib.streakDays(records, now), 2, '12/13・12/14で2日連続');
assert.strictEqual(lib.streakDays(records, d(2026, 12, 15)), 2, '翌日は昨日から数えて2日');
assert.strictEqual(lib.streakDays(records, d(2026, 12, 17)), 0, '3日空くと0日');
assert.strictEqual(lib.streakDays([], now), 0, '記録なしは0日');
console.log('ok: 連続記録日数');

// --- 週の振り返り ---
var w = lib.weeklyReview(records, ['m1', 'm2'], now);
assert.strictEqual(w.days.length, 7);
assert.strictEqual(w.days[6].points, 35, '最終日（今日）は35pt');
assert.strictEqual(w.days[5].points, 15, '昨日は15pt');
assert.strictEqual(w.topChore, '料理', '今週最多は料理');
assert.strictEqual(w.topCount, 2, '7日窓内の料理は2回（12/1は窓外）');
assert.strictEqual(w.totals.m1, 25);
assert.strictEqual(w.totals.m2, 25);
console.log('ok: 週の振り返り');

// --- 名前変更・家事追加（状態操作） ---
var state = lib.defaultState();
assert.strictEqual(state.members.length, 2);
assert.strictEqual(state.members[0].name, '巽');
assert.strictEqual(state.chores.length, 8);
assert.strictEqual(state.chores.filter(function (c) { return c.name === '料理'; })[0].points, 15);
state.members[1].name = 'あいこ';
assert.strictEqual(state.members[1].name, 'あいこ');
state.chores.push({ id: 'c9', name: 'ベランダ掃除', points: 12 });
assert.strictEqual(state.chores.length, 9);
state.chores[8].points = 20;
assert.strictEqual(state.chores[8].points, 20);
console.log('ok: 名前変更・家事追加・ポイント変更');

// --- 保存・復元（localStorage 相当のラウンドトリップ） ---
var fakeStorage = {};
var saved = JSON.stringify(state);
fakeStorage[lib.STORAGE_KEY] = saved;
var restored = JSON.parse(fakeStorage[lib.STORAGE_KEY]);
assert.strictEqual(restored.members[1].name, 'あいこ');
assert.strictEqual(restored.chores.length, 9);
assert.strictEqual(restored.chores[8].points, 20);
console.log('ok: 保存・復元（JSON ラウンドトリップ）');

// --- 期間の開始日 ---
assert.strictEqual(lib.localDateStr(lib.periodStart('week', now)), '2026-12-14', '月曜は週の初日');
assert.strictEqual(lib.localDateStr(lib.periodStart('week', d(2026, 12, 16))), '2026-12-14', '水曜の週初めは月曜');
assert.strictEqual(lib.localDateStr(lib.periodStart('month', now)), '2026-12-01');

console.log('ALL TESTS PASSED');
