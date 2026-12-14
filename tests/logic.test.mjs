import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const G = require('../src/game.js');
let passed = 0;
function test(name, fn){ fn(); passed++; console.log('ok -', name); }

test('状態生成', () => {
  const s = G.createState({ name:'テスト兵', faction:'zeon', seed:42 });
  assert.equal(s.v, 1); assert.equal(s.faction, 'zeon'); assert.equal(s.monthIdx, 0); assert.equal(s.ap, 3);
  assert.equal(s.people.length, 4); assert.equal(s.unit.kind, 'MS');
  assert.deepEqual(G.validateSave(s), []);
  const f = G.createState({ faction:'fed', seed:1 });
  assert.notEqual(f.unit.kind, 'MS');
});

test('日常行動でAP消費と能力変化', () => {
  const s = G.createState({ seed:7 });
  const before = s.stats.pilot;
  const r = G.dailyAction(s, 'training');
  assert.equal(r.ok, true); assert.equal(s.ap, 2); assert.ok(s.stats.pilot > before);
  const trustBefore = s.people[0].trust;
  G.dailyAction(s, 'social', s.people[0].id);
  assert.ok(s.people[0].trust > trustBefore);
});

test('戦闘でmerit/kills変化', () => {
  const s = G.createState({ faction:'zeon', seed:99 });
  s.stats.pilot = 90; s.stats.shoot = 90;
  const r = G.resolveEncounter(s, 'front');
  assert.equal(r.ok, true); assert.ok(s.merit > 0); assert.equal(s.sorties, 1); assert.ok(s.kills >= 0);
  assert.equal(s.missionDone, true);
});

test('昇進', () => {
  const s = G.createState({ seed:3 });
  s.merit = 30;
  assert.equal(G.checkPromotion(s), true);
  assert.ok(s.rankIdx >= 2);
  assert.ok(s.medals.length >= 1);
});

test('月進行で終戦到達', () => {
  const s = G.createState({ faction:'zeon', seed:123 });
  s.stats.pilot = 100; s.stats.shoot = 100; s.stats.melee = 100; s.hp = 100;
  for (let i = 0; i < 20 && s.phase !== 'ended' && s.phase !== 'dead'; i++) {
    s.hp = 100; s.unit.condition = 100; s.fatigue = 0;
    if (G.TACTICAL_MONTHS.includes(s.monthIdx)) {
      const b = G.createTactical(s); G.tacticalAuto(s, b);
    } else {
      G.resolveEncounter(s, 'support');
    }
    s.hp = Math.max(s.hp, 50);
    const r = G.advanceMonth(s);
    if (r.ended) break;
  }
  assert.equal(s.phase, 'ended');
  assert.ok(s.endingTitle);
});

test('セーブ形式の往復', () => {
  const s = G.createState({ name:'往復', faction:'fed', seed:5 });
  G.dailyAction(s, 'study');
  const parsed = G.parseState(G.serializeState(s));
  assert.deepEqual(parsed, JSON.parse(JSON.stringify(s)));
});

test('戦死で人生記録生成', () => {
  const s = G.createState({ seed:8 });
  s.hp = 1; s.unit.condition = 0; s.fatigue = 100; s.stats.pilot = 0; s.stats.shoot = 0; s.stats.melee = 0;
  // 決定的に戦死させるため複数シードで試行し、少なくとも記録生成経路を確認する
  let died = false;
  for (let seed = 1; seed < 200 && !died; seed++) {
    const t = G.createState({ seed });
    t.hp = 1; t.unit.condition = 0; t.fatigue = 100; t.stats.pilot = 0; t.stats.shoot = 0; t.stats.melee = 0; t.stats.command = 0;
    G.resolveEncounter(t, 'front');
    if (t.phase === 'dead') {
      died = true;
      const rec = G.makeRecord(t);
      assert.equal(rec.endingTitle, '戦死');
      assert.ok(rec.timeline.length >= 1);
    }
  }
  assert.equal(died, true);
});

test('戦術SLGオートと進路分岐', () => {
  const s = G.createState({ faction:'zeon', seed:21 });
  s.monthIdx = 3;
  const b = G.createTactical(s);
  assert.equal(b.w, 8); assert.equal(b.h, 6);
  const f = G.tacticalAuto(s, b);
  assert.equal(f.ok, true); assert.equal(s.missionDone, true);
  s.monthIdx = 12;
  assert.equal(G.chooseCareer(s, 'special').ok, true);
  assert.equal(s.flags.careerPath, 'special');
});

test('専用カラーは条件解放', () => {
  const s = G.createState({ seed:2 });
  assert.equal(G.dailyAction(s, 'paint').ok, false);
  s.merit = 25;
  assert.equal(G.dailyAction(s, 'paint').ok, true);
  assert.equal(s.customPaint, true);
});

console.log('All', passed, 'tests passed');
