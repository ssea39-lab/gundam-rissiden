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


test('戦術SLGオートは能力で勝敗が変わる', () => {
  function mk(faction, strong, month) {
    const s = G.createState({ faction, seed: 42 });
    s.monthIdx = month;
    if (strong) { for (const k in s.stats) s.stats[k] = 100; s.unit = G.unitFor(faction, month, 7, 20); s.supply = 90; s.morale = 90; }
    else { for (const k in s.stats) s.stats[k] = 0; s.unit.condition = 10; s.supply = 0; s.injury = 80; s.fatigue = 90; s.morale = 10; }
    return s;
  }
  for (const f of ['fed', 'zeon']) {
    const ss = mk(f, true, 15);
    const rs = G.tacticalAuto(ss, G.createTactical(ss));
    assert.equal(rs.result.outcome, 'victory', f + ' strong should win');
    assert.ok(ss.history > 0);
    const ws = mk(f, false, 15);
    const rw = G.tacticalAuto(ws, G.createTactical(ws));
    assert.equal(rw.result.outcome, 'defeat', f + ' weak should lose');
    assert.equal(ws.history, 0);
    assert.ok(rw.result.damage > rs.result.damage);
  }
  // 中堅・最終決戦: 移動規則の統一（案1）後の仕様で再定義（2026-12-18）。
  // 旧仕様では「中堅ジオンは連邦と違う結果（敗北）になる」ことを陣営非対称として
  // 固定していたが、それはオートの直進移動が自機を敵全員の射程へ運ぶ不具合に
  // 起因する結果だったため、仕様変更に伴い期待値を改めた。
  // 新仕様: オートの移動規則は手動操作と同一（autoMoveBestCell）。中堅の自機は
  // 両陣営とも最終決戦に勝利できる。能力による勝敗の差（強い自機は勝利・
  // 弱い自機は敗北）は上のループで引き続き固定する。
  function mid(faction) {
    const s = G.createState({ faction, seed: 42 });
    s.monthIdx = 15;
    for (const k in s.stats) s.stats[k] = 55;
    s.unit = G.unitFor(faction, 15, 4, 10); s.supply = 60; s.morale = 60;
    return s;
  }
  const fm = mid('fed'); const fmb = G.createTactical(fm); const fmr = G.tacticalAuto(fm, fmb);
  const zm = mid('zeon'); const zmb = G.createTactical(zm); const zmr = G.tacticalAuto(zm, zmb);
  assert.equal(fmr.result.outcome, 'victory');
  assert.equal(zmr.result.outcome, 'victory', 'zeon mid should win under unified auto-move rule');
  assert.ok(zm.history > 0);
  // 回帰固定: タイブレーク（同点時は走査順 x昇順→y昇順で最初のマス）の挙動を固定する。
  // 移動規則や走査順を変えると自機の最終位置が変わるため、変更時はこの期待値も見直すこと。
  // 候補C（敵強度E6）の採用（2026-12-18）で連邦側の敵が強くなり、戦闘の流れが
  // 変わったため、連邦の最終位置の期待値を '4,3' から '3,2' へ見直した。
  // ジオン側は敵強度が変わらないため '4,3' のまま。
  const fp = fmb.units.find(u => u.id === 'player');
  const zp = zmb.units.find(u => u.id === 'player');
  assert.equal(fp.x + ',' + fp.y, '3,2', 'fed mid final position (tie-break scan order)');
  assert.equal(zp.x + ',' + zp.y, '4,3', 'zeon mid final position (tie-break scan order)');
});

test('敵強度は候補C（E6）の式で固定される', () => {
  // 候補C（2026-12-18 片山決定）: 敵HPは一律1.1倍・敵攻撃は一律+1（E4）。
  // さらに連邦プレイ時の相手だけ月次追加強化: HP×(1+0.02m)、攻撃は月7で+1・月11以降+2（E6）。
  // 難易度の着地点（200シード計測）を固定するための回帰テスト。式を変える場合は
  // proposal-b/adjust/ENEMY_LANDING_CANDIDATES.md の計測と合わせて見直すこと。
  const expected = {
    zeon: { 3:[35,11], 7:[40,13], 11:[45,15], 15:[51,17] },
    fed:  { 3:[37,11], 7:[46,14], 11:[55,17], 15:[66,19] }
  };
  for (const f of ['zeon', 'fed']) for (const m of [3, 7, 11, 15]) {
    const s = G.createState({ faction: f, seed: 42 });
    s.monthIdx = m;
    const e1 = G.createTactical(s).units.find(u => u.id === 'e1');
    assert.equal(e1.hp, expected[f][m][0], f + ' m' + m + ' enemy hp');
    assert.equal(e1.atk, expected[f][m][1], f + ' m' + m + ' enemy atk');
  }
});

test('改変度ゲート: 通算出撃8未満の大作戦勝利は改変度が半減する（バランス調整 2026-12-19）', () => {
  // 純粋関数の境界: 勝利時点の通算出撃が 7 以下は半減（切り捨て）、8 以上は全額
  const op3 = G.MAJOR_OPS[3]; // history 8
  assert.equal(G.majorOpHistoryGain(op3, 0), 4);
  assert.equal(G.majorOpHistoryGain(op3, 7), 4, '通算出撃7は半減');
  assert.equal(G.majorOpHistoryGain(op3, 8), 8, '通算出撃8で全額');
  assert.equal(G.majorOpHistoryGain(G.MAJOR_OPS[7], 7), 2, 'history 5 の半減は切り捨てで 2');
  assert.equal(G.majorOpHistoryGain(null, 0), 0);
  // 実戦での境界: 出撃前の sorties が 6 なら勝利時点で 7 → 半減、7 なら勝利時点で 8 → 全額
  function winAtMonth3(sortiesBefore) {
    const s = G.createState({ faction: 'zeon', seed: 42 });
    s.monthIdx = 3; s.sorties = sortiesBefore;
    for (const k in s.stats) s.stats[k] = 100;
    s.unit = G.unitFor('zeon', 3, 7, 20); s.supply = 90; s.morale = 90;
    const f = G.tacticalAuto(s, G.createTactical(s));
    assert.equal(f.result.outcome, 'victory');
    return s.history;
  }
  assert.equal(winAtMonth3(6), 4, '勝利時点の通算出撃7 → 改変度は半減の 4');
  assert.equal(winAtMonth3(7), 8, '勝利時点の通算出撃8 → 改変度は全額の 8');
  // ブリーフィング表示も同じゲートで実加算に一致する（説明と実装の一致）
  const bLow = G.createState({ faction: 'fed', seed: 5 });
  bLow.monthIdx = 3; // sorties 0 → 勝利時点 1 で半減
  const bfLow = G.missionBriefing(bLow);
  assert.equal(bfLow.historyBonus, 4); assert.equal(bfLow.historyBase, 8); assert.equal(bfLow.historyHalved, true);
  const bHigh = G.createState({ faction: 'fed', seed: 5 });
  bHigh.monthIdx = 3; bHigh.sorties = 7; // 勝利時点 8 で全額
  const bfHigh = G.missionBriefing(bHigh);
  assert.equal(bfHigh.historyBonus, 8); assert.equal(bfHigh.historyHalved, false);
});

test('手動プレイの行動済み制限と敵ターン', () => {
  const s = G.createState({ faction: 'zeon', seed: 21 });
  s.monthIdx = 3;
  const b = G.createTactical(s);
  assert.equal(G.tacticalMove(b, 'player', 2, 3).ok, true);
  assert.equal(G.tacticalMove(b, 'player', 3, 3).ok, false);
  const enemyBefore = b.units.filter(u => u.side === 'enemy').map(u => u.x + ',' + u.y).join('|');
  assert.equal(G.tacticalEndTurn(b).ok, true);
  assert.equal(b.turn, 2);
  assert.equal(b.units.find(u => u.id === 'player').moved, false);
  const enemyAfter = b.units.filter(u => u.side === 'enemy').map(u => u.x + ',' + u.y).join('|');
  assert.notEqual(enemyAfter, enemyBefore);
  // 攻撃は1ターン1回
  const s2 = G.createState({ faction: 'zeon', seed: 21 });
  s2.monthIdx = 3;
  const b2 = G.createTactical(s2);
  const player = b2.units.find(u => u.id === 'player');
  const e1 = b2.units.find(u => u.id === 'e1');
  player.x = e1.x - 1; player.y = e1.y;
  assert.equal(G.tacticalAttack(b2, 'player', 'e1').ok, true);
  assert.equal(G.tacticalAttack(b2, 'player', 'e1').ok, false);
});

test('途中終了は撤退扱いで歴史改変が入らない', () => {
  const s = G.createState({ faction: 'zeon', seed: 21 });
  s.monthIdx = 3;
  const b = G.createTactical(s);
  const f = G.finishTactical(s, b, { retreat: true });
  assert.equal(f.result.outcome, 'retreat');
  assert.equal(f.result.victory, false);
  assert.equal(s.history, 0);
  assert.ok(f.result.damage <= 15);
  assert.equal(s.missionDone, true);
});

test('補給・負傷・士気が戦闘力に反映される', () => {
  const s = G.createState({ faction: 'zeon', seed: 1 });
  s.supply = 100; const high = G.combatPower(s);
  s.supply = 0; const low = G.combatPower(s);
  assert.ok(low < high);
  s.supply = 55; const base = G.combatPower(s);
  s.injury = 80; assert.ok(G.combatPower(s) < base);
  s.injury = 0; s.morale = 100; assert.ok(G.combatPower(s) > base);
  // 整備の回復量も補給で変わる
  const t = G.createState({ faction: 'zeon', seed: 1 });
  t.unit.condition = 0; t.supply = 100;
  G.dailyAction(t, 'maintenance');
  const recoveredHigh = t.unit.condition;
  const t2 = G.createState({ faction: 'zeon', seed: 1 });
  t2.unit.condition = 0; t2.supply = 0;
  G.dailyAction(t2, 'maintenance');
  assert.ok(t2.unit.condition < recoveredHigh);
});

test('validateSaveが不正な中身を拒否する', () => {
  const ok = G.createState({ seed: 1 });
  assert.deepEqual(G.validateSave(ok), []);
  const frac = G.createState({ seed: 1 }); frac.monthIdx = 1.5;
  assert.ok(G.validateSave(frac).length > 0);
  const noLines = G.createState({ seed: 1 }); delete noLines.people[0].lines;
  assert.ok(G.validateSave(noLines).length > 0);
  const noCareer = G.createState({ seed: 1 }); delete noCareer.career.captain;
  assert.ok(G.validateSave(noCareer).length > 0);
  const badLog = G.createState({ seed: 1 }); badLog.log = ['文字列'];
  assert.ok(G.validateSave(badLog).length > 0);
  const badRank = G.createState({ seed: 1 }); badRank.rankIdx = 99;
  assert.ok(G.validateSave(badRank).length > 0);
  assert.throws(() => G.parseState(JSON.stringify(frac)), /セーブ形式エラー/);
  assert.throws(() => G.parseState('{壊れたJSON'), /セーブ形式エラー/);
});

test('破損した人生記録でも落ちない', () => {
  assert.deepEqual(G.normalizeRecords('null'), []);
  assert.deepEqual(G.normalizeRecords('{"a":1}'), []);
  assert.deepEqual(G.normalizeRecords('壊れた'), []);
  assert.deepEqual(G.normalizeRecords(null), []);
  const recs = G.normalizeRecords('[{"name":"x"}]');
  assert.equal(recs.length, 1);
  assert.deepEqual(recs[0].timeline, []);
  assert.deepEqual(recs[0].medals, []);
});

test('連邦終盤機体がジオン終盤機より強く救済ルートがある', () => {
  const zeonLate = G.unitFor('zeon', 15, 7, 20);
  const fedBase = G.unitFor('fed', 15, 0, 0);
  const fedProtoByRank = G.unitFor('fed', 15, 4, 0);
  const fedProtoBySorties = G.unitFor('fed', 15, 0, 10);
  assert.ok(fedBase.power > zeonLate.power);
  assert.ok(fedProtoByRank.power > fedBase.power);
  assert.equal(fedProtoBySorties.power, fedProtoByRank.power);
  // 序盤はジオンが強い
  assert.ok(G.unitFor('zeon', 0, 0, 0).power > G.unitFor('fed', 0, 0, 0).power);
});

test('オートセーブ保護ガードの判定', () => {
  const empty = [0, 1, 2, 3].map(slot => ({ slot, empty: true }));
  const full = [
    { slot: 0, empty: false, name: '既存の人生' },
    { slot: 1, empty: false, name: '手動セーブ' },
    { slot: 2, empty: true },
    { slot: 3, empty: false, error: true }
  ];
  // slot 0 あり→入隊確定は確認必要、なし→不要
  assert.equal(G.needsSaveConfirm(full, 'new-game', 0), true);
  assert.equal(G.needsSaveConfirm(empty, 'new-game', 0), false);
  // slot 0 削除は確認必要、手動スロット削除は不要
  assert.equal(G.needsSaveConfirm(full, 'delete', 0), true);
  assert.equal(G.needsSaveConfirm(empty, 'delete', 0), false);
  assert.equal(G.needsSaveConfirm(full, 'delete', 1), false);
  // 既存あり手動スロット上書きは確認必要、空きスロットは不要
  assert.equal(G.needsSaveConfirm(full, 'overwrite', 1), true);
  assert.equal(G.needsSaveConfirm(full, 'overwrite', 2), false);
  // 破損セーブも占有として扱い、上書き前に確認する
  assert.equal(G.needsSaveConfirm(full, 'overwrite', 3), true);
  // 一覧が取れない場合は確認不要（ガードで止めない）
  assert.equal(G.needsSaveConfirm([], 'new-game', 0), false);
  assert.equal(G.needsSaveConfirm(null, 'overwrite', 1), false);
  assert.equal(G.saveSlotOccupied(full, 0), true);
  assert.equal(G.saveSlotOccupied(empty, 0), false);
});

test('能力値ラベルは全キーに日本語表示がある（Phase 1-A 項目2）', () => {
  // セーブ形式v1の内部キーは変えず、表示ラベルだけを分離したことを固定する
  const expected = { pilot:'操縦', shoot:'射撃', melee:'格闘', command:'指揮', wit:'知略', politics:'政治', charm:'魅力', mechanic:'整備' };
  assert.deepEqual(G.STAT_LABELS, expected);
  for (const faction of ['zeon', 'fed']) {
    const s = G.createState({ name:'ラベル確認', faction, seed:7 });
    // 状態が持つ能力キー全件にラベルがあり、余分なラベルもない
    assert.deepEqual(Object.keys(G.STAT_LABELS).sort(), Object.keys(s.stats).sort());
  }
});

test('出撃警告と出撃済み表示のUI配線がある（Phase 1-A 項目1）', () => {
  // UI描画はブラウザ側コードのため、ソース上の配線を回帰として固定する（実表示は画面確認で別途検証）
  const src = require('node:fs').readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(src.includes("state.missionDone||(battle&&!battle.finished)?'（出撃済み）'"), '行動残りに（出撃済み）を付ける（戦術SLG進行中も含む）');
  assert.ok(src.includes('class="sortie-warning"'), '警告帯のクラスを使う');
  assert.ok(src.includes('先に出撃（または後方勤務）すると、今月の日常行動は終了します'), '警告帯の文言がある（後方勤務も同様に終了する旨を含む）');
  assert.ok(src.includes('class="sortie-note"'), '残り0回の案内クラスを使う');
  // 戦術SLG進行中（再開表示）は警告帯を出さない
  assert.ok(src.includes('state.missionDone || (battle && !battle.finished) ||'), '警告帯の抑制条件に進行中バトルを含む');
  // 確認ダイアログは局面戦闘と戦術SLG開始の両方に配線される
  const confirmCount = (src.match(/window\.confirm\('出撃しますか？ 残りの日常行動/g) || []).length;
  assert.equal(confirmCount, 2);
  // 戦術SLGの確認は新規開始時のみ（再開時は確認しない）で、AP残りがあるときだけ出す
  assert.ok(src.includes('(!battle||battle.finished) && state.ap>0'), '戦術SLG確認の条件（新規開始かつAP残りあり）');
  const css = require('node:fs').readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.sortie-warning{'), '警告帯のスタイルがある');
  assert.ok(css.includes('.sortie-note{'), '案内のスタイルがある');
});

test('生成イラストのUI配線がある（ビジュアル強化）', () => {
  // タイトルと各シーンのバナーに、自前生成イラスト（assets.js のデータURI）を表示する配線を固定する
  const html = require('node:fs').readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  for (const key of ['keyVisual', 'bridge', 'lounge', 'hangar']) {
    assert.ok(html.includes('data-asset="' + key + '"'), 'index.html に data-asset="' + key + '" がある');
  }
  assert.ok(html.includes('<script src="assets.js"></script>'), 'assets.js を読み込む');
  const src = require('node:fs').readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(src.includes('window.GAME_ASSETS'), 'game.js が GAME_ASSETS を参照する');
  assert.ok(src.includes("querySelectorAll('img[data-asset]')"), 'img[data-asset] へ src を流し込む');
  const css = require('node:fs').readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.asset-img{'), 'イラスト表示のスタイルがある');
  assert.ok(css.includes('.scene-banner{'), 'シーンバナーのスタイルがある');
  const assets = require('node:fs').readFileSync(new URL('../src/assets.js', import.meta.url), 'utf8');
  assert.ok(assets.includes('window.GAME_ASSETS'), 'assets.js が GAME_ASSETS を定義する');
  for (const key of ['keyVisual', 'bridge', 'lounge', 'hangar']) {
    assert.ok(assets.includes(key + ": 'data:image/jpeg;base64,"), 'assets.js に ' + key + ' のデータURIがある');
  }
});

test('キャラ絵と機体絵のUI配線がある（ビジュアル更新2）', () => {
  // 人物ポートレート8名と機体絵7種（Leonardo AI生成、assets.js のデータURI）を表示する配線を固定する
  const assets = require('node:fs').readFileSync(new URL('../src/assets.js', import.meta.url), 'utf8');
  for (const key of ['personF1', 'personF2', 'personF3', 'personF4', 'personZ1', 'personZ2', 'personZ3', 'personZ4', 'unitZeon1', 'unitZeon2', 'unitZeon3', 'unitFedTank', 'unitFedAir', 'unitFedMs', 'unitFedProto']) {
    assert.ok(assets.includes(key + ": 'data:image/jpeg;base64,"), 'assets.js に ' + key + ' のデータURIがある');
  }
  const src = require('node:fs').readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  // 人物: personAvatar が GAME_ASSETS のポートレートを優先し、SVGへフォールバックする
  assert.ok(src.includes("window.GAME_ASSETS[key]"), 'personAvatar がポートレートを参照する');
  assert.ok(src.includes('viewBox="0 0 60 60"'), 'SVGアバターのフォールバックが残っている');
  // 機体: unitFor が返す全機体名が UNIT_ART に対応付いている
  assert.ok(src.includes('UNIT_ART'), 'UNIT_ART の対応表がある');
  for (const faction of ['fed', 'zeon']) {
    for (let m = 0; m <= 15; m++) {
      for (const rankIdx of [0, 4]) {
        const u = G.unitFor(faction, m, rankIdx, 10);
        assert.ok(src.includes("'" + u.name + "':"), 'UNIT_ART に ' + u.name + ' の対応がある');
      }
    }
  }
  assert.ok(src.includes('unitArtImg(state.unit, state.customPaint, state.color)'), 'ステータス表示に機体絵が配線されている（第3弾で塗装色の反映引数を追加）');
  const css = require('node:fs').readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.unit-art{'), '機体絵のスタイルがある');
  assert.ok(css.includes('img.avatar{'), 'ポートレート表示のスタイルがある');
});

test('補給調達で補給が回復する（連邦は資金のみ・回復量が大きい）', () => {
  const s = G.createState({ faction: 'fed', seed: 11 });
  s.supply = 50; s.money = 100;
  const r = G.dailyAction(s, 'procure');
  assert.equal(r.ok, true);
  assert.equal(s.money, 70);
  assert.ok(s.supply >= 62 && s.supply <= 68, '連邦の回復量は12〜18: ' + s.supply);
  assert.equal(s.ap, 2);
});

test('補給調達はジオンだと影響力も消費し回復量が小さい（陣営差）', () => {
  const z = G.createState({ faction: 'zeon', seed: 11 });
  z.supply = 30; z.money = 100; z.influence = 10;
  const r = G.dailyAction(z, 'procure');
  assert.equal(r.ok, true);
  assert.equal(z.money, 70);
  assert.equal(z.influence, 7);
  assert.ok(z.supply >= 37 && z.supply <= 41, 'ジオンの回復量は7〜11: ' + z.supply);
  // 同条件の連邦より回復量が小さい
  const f = G.createState({ faction: 'fed', seed: 11 });
  f.supply = 30; f.money = 100;
  G.dailyAction(f, 'procure');
  assert.ok(f.supply > z.supply);
});

test('補給調達の前提条件が不足するとAPも資源も消費しない', () => {
  // 資金不足
  const poor = G.createState({ faction: 'fed', seed: 5 });
  poor.supply = 10; poor.money = 29;
  const r1 = G.dailyAction(poor, 'procure');
  assert.equal(r1.ok, false); assert.equal(poor.ap, 3); assert.equal(poor.money, 29); assert.equal(poor.supply, 10);
  // ジオンの影響力不足
  const z = G.createState({ faction: 'zeon', seed: 5 });
  z.supply = 10; z.money = 100; z.influence = 2;
  const r2 = G.dailyAction(z, 'procure');
  assert.equal(r2.ok, false); assert.equal(z.ap, 3); assert.equal(z.money, 100); assert.equal(z.influence, 2); assert.equal(z.supply, 10);
  // 補給満タン
  const full = G.createState({ faction: 'fed', seed: 5 });
  full.supply = 100; full.money = 100;
  const r3 = G.dailyAction(full, 'procure');
  assert.equal(r3.ok, false); assert.equal(full.ap, 3); assert.equal(full.money, 100);
});

test('ジオンでも補給を回復できる手段がある（月次で減っても立て直せる）', () => {
  // ジオンは月次で補給が必ず減る仕様のため、調達で回復できることを通しで固定する
  const s = G.createState({ faction: 'zeon', seed: 21 });
  s.money = 200; s.influence = 30;
  const start = s.supply;
  // 出撃をこなして月を進める（月次で補給が減る）
  G.resolveEncounter(s, 'front');
  G.advanceMonth(s);
  assert.ok(s.supply < start, '月次でジオンの補給は減る: ' + start + ' -> ' + s.supply);
  s.money = 200; s.influence = 30;
  const before = s.supply;
  const r = G.dailyAction(s, 'procure');
  assert.equal(r.ok, true);
  assert.ok(s.supply > before, '調達で補給が回復する: ' + before + ' -> ' + s.supply);
  // セーブ形式は壊れていない
  assert.deepEqual(G.validateSave(s), []);
});

test('補給調達の境界: ジオンは影響力ちょうど3で実行でき、上限では実回復量を表示する', () => {
  // 影響力ちょうど3（コストと同値）で実行でき、影響力は0になる
  const z = G.createState({ faction: 'zeon', seed: 9 });
  z.supply = 50; z.money = 100; z.influence = 3;
  const rz = G.dailyAction(z, 'procure');
  assert.equal(rz.ok, true); assert.equal(z.influence, 0);
  // 補給98から調達すると100で頭打ちになり、メッセージの回復量は実回復量（2）と一致する
  const f = G.createState({ faction: 'fed', seed: 9 });
  f.supply = 98; f.money = 100;
  const rf = G.dailyAction(f, 'procure');
  assert.equal(rf.ok, true); assert.equal(f.supply, 100);
  assert.ok(rf.message.includes('補給が2回復した'), '実回復量を表示する: ' + rf.message);
});

test('任務ブリーフィングは既存データだけから生成される（UI改善・出撃前の説明）', () => {
  // 通常任務の月: 局面戦闘・歴史改変ボーナスなし・出撃は任意（決定3-A: 後方勤務でも月を進められる）
  const s = G.createState({ faction: 'fed', seed: 5 });
  const b0 = G.missionBriefing(s);
  assert.equal(b0.kind, 'encounter'); assert.equal(b0.opName, null); assert.equal(b0.historyBonus, 0);
  assert.equal(b0.required, false); assert.equal(b0.rearDuty, true);
  assert.ok(b0.requiredText.includes('後方勤務'), '通常月は後方勤務で進める旨が明示される: ' + b0.requiredText);
  assert.equal(b0.dateLabel, 'U.C.0078年10月'); assert.equal(b0.situation, G.warReport(s));
  assert.equal(b0.unitName, s.unit.name); assert.equal(b0.supply, s.supply);
  // 大作戦の月（monthIdx 3）: 戦術SLG・作戦名と改変ボーナスは MAJOR_OPS の値と一致する。出撃は必須のまま
  // （改変度ゲートが掛からない通算出撃で確認する。ゲートの境界は別テストで固定）
  s.monthIdx = 3; s.sorties = 10;
  const b3 = G.missionBriefing(s);
  assert.equal(b3.kind, 'tactical'); assert.equal(b3.opName, 'ルウム戦役');
  assert.equal(b3.historyBonus, G.MAJOR_OPS[3].history);
  assert.ok(b3.title.includes('ルウム戦役'));
  assert.equal(b3.required, true); assert.equal(b3.rearDuty, false);
  assert.ok(b3.requiredText.includes('後方勤務では進めない'), '大作戦月は必須が明示される: ' + b3.requiredText);
  // 最終決戦（monthIdx 15）: 翌月ではなく終戦へ進むため、必須の文言もそれに合わせる
  s.monthIdx = 15;
  const b15 = G.missionBriefing(s);
  assert.equal(b15.kind, 'tactical'); assert.equal(b15.opName, '最終決戦'); assert.equal(b15.historyBonus, 12);
  assert.ok(b15.requiredText.includes('終戦を迎えられない'), '最終月は終戦の文言になる: ' + b15.requiredText);
});

test('戦術SLGの範囲算出は移動・攻撃ルールと一致する（UI改善・範囲表示）', () => {
  const s = G.createState({ faction: 'zeon', seed: 3 });
  s.monthIdx = 3;
  const battle = G.createTactical(s);
  const player = battle.units.find(u => u.id === 'player');
  const info = G.tacticalRangeInfo(battle, 'player');
  assert.equal(info.unit, player);
  // 移動可能マス: 全て距離 <= move の空きマスで、範囲外・占有マスは含まれない
  assert.ok(info.moveCells.length > 0);
  for (const c of info.moveCells) {
    assert.ok(Math.abs(c.x - player.x) + Math.abs(c.y - player.y) <= player.move, '移動範囲内');
    assert.ok(!battle.units.some(v => v.hp > 0 && v.x === c.x && v.y === c.y), '占有マスは含まない');
  }
  const ally1 = battle.units.find(u => u.id === 'ally1');
  assert.ok(!info.moveCells.some(c => c.x === ally1.x && c.y === ally1.y), '僚機のマスは移動不可');
  assert.ok(!info.moveCells.some(c => Math.abs(c.x - player.x) + Math.abs(c.y - player.y) > player.move), '範囲外は含まない');
  // 算出した移動可能マスへは tacticalMove が成功し、範囲外は失敗する（ルールと表示の一致）
  const dest = info.moveCells[0];
  const clone = JSON.parse(JSON.stringify(battle));
  assert.equal(G.tacticalMove(clone, 'player', dest.x, dest.y).ok, true);
  const far = { x: player.x, y: player.y + player.move + 2 };
  if (far.y < battle.h) assert.equal(G.tacticalMove(JSON.parse(JSON.stringify(battle)), 'player', far.x, far.y).ok, false);
  // 初期配置では敵は射程外（攻撃可能対象なし）。自機を敵の隣へ置くと対象と攻撃範囲に現れる
  assert.deepEqual(info.targets, []);
  player.x = 5; player.y = 2;
  const info2 = G.tacticalRangeInfo(battle, 'player');
  assert.ok(info2.targets.includes('e1'), '射程内の敵が攻撃可能対象になる');
  assert.ok(info2.attackCells.some(c => c.x === 6 && c.y === 2), '敵のマスが攻撃範囲に含まれる');
  // tacticalAttack も同じ相手に成功する（表示とルールの一致）
  assert.equal(G.tacticalAttack(battle, 'player', 'e1').ok, true);
  // 存在しないユニット・撃破済みユニットは空の結果
  assert.equal(G.tacticalRangeInfo(battle, 'nope').unit, null);
  // 敵ユニット・終了済み戦闘・撃破済みユニットも空の結果（tacticalMove/Attack が扱わない対象は範囲を出さない）
  assert.equal(G.tacticalRangeInfo(battle, 'e2').unit, null);
  const dead = JSON.parse(JSON.stringify(battle));
  dead.units.find(u => u.id === 'player').hp = 0;
  assert.equal(G.tacticalRangeInfo(dead, 'player').unit, null);
  const fin = JSON.parse(JSON.stringify(battle));
  fin.finished = true;
  const finInfo = G.tacticalRangeInfo(fin, 'player');
  assert.equal(finInfo.unit, null); assert.deepEqual(finInfo.moveCells, []); assert.deepEqual(finInfo.targets, []);
});

test('UI改善5点の配線がある（片山テストプレイ指摘 2026-12-19）', () => {
  // UI描画はブラウザ側コードのため、ソース上の配線を回帰として固定する（実表示は画面確認で別途検証）
  const fs = require('node:fs');
  const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // 1. パラメータのバー表示
  assert.ok(src.includes('meterHtml('), 'バー表示ヘルパーがある');
  for (const label of ['体力', '補給', '機体状態', '士気', '疲労', '負傷']) {
    assert.ok(src.includes("meterHtml('" + label + "'"), label + ' のバーがある');
  }
  assert.ok(css.includes('.bar i.ok{') && css.includes('.bar i.warn{') && css.includes('.bar i.bad{'), 'バーの状態色がある');
  // 2. 話す相手はコンボボックスではなく画像カードで選ぶ
  assert.ok(html.includes('id="person-picker"'), '相手選択のカード置き場がある');
  assert.ok(!html.includes('person-select'), '相手選択のコンボボックスは撤去した');
  assert.ok(src.includes('person-card'), '人物カードを描画する');
  assert.ok(src.includes('selectedPersonId'), '選択中の相手を保持する');
  assert.ok(src.includes('personAvatar(p)'), 'カードにポートレート（フォールバック付き）を使う');
  // 3. 出撃前ブリーフィング
  assert.ok(src.includes('missionBriefing(state)'), 'ブリーフィングを生成して表示する');
  assert.ok(src.includes('class="briefing"'), 'ブリーフィングの枠がある');
  assert.ok(css.includes('.briefing{'), 'ブリーフィングのスタイルがある');
  // 4. セーブ関連は出撃エリアから離し、画面下部（記録の後ろ）へ移す
  assert.ok(html.indexOf('id="save-manual"') > html.indexOf('id="log"'), 'セーブは記録より後ろ（画面下部）にある');
  assert.ok(html.includes('class="save-zone"'), 'セーブゾーンの区切りがある');
  assert.ok(css.includes('.save-zone{'), 'セーブゾーンのスタイルがある');
  // 5. 戦術SLGの範囲表示
  assert.ok(src.includes('tacticalRangeInfo(battle, selectedUnit)'), '範囲算出を盤面描画に使う');
  for (const cls of ['movable', 'inrange', 'targetable']) {
    assert.ok(src.includes(cls), cls + ' のハイライトを付ける');
    assert.ok(css.includes('.cell.' + cls + '{'), cls + ' のスタイルがある');
  }
});

test('デブリーフィングはlastResultと現在の状態だけから生成される（UI改善第2弾・項目3）', () => {
  const s = G.createState({ faction: 'fed', seed: 5 });
  assert.equal(G.missionDebrief(s), null, '出撃前はデブリーフィングなし');
  const r = G.resolveEncounter(s, 'front');
  const db = G.missionDebrief(s);
  assert.equal(db.summary, r.result.summary);
  assert.equal(db.kills, r.result.kills);
  assert.equal(db.merit, r.result.merit);
  assert.equal(db.moneyGain, r.result.merit * 2, '資金収入は功績×2（applyCombatResult の仕様どおり）');
  assert.equal(db.damage, r.result.damage);
  assert.equal(db.unitDamage, r.result.unitDamage);
  assert.equal(db.historyGain, 0, '通常任務の月は歴史改変ボーナスなし');
  assert.equal(db.outcome, r.result.victory ? 'victory' : 'defeat');
  assert.deepEqual(db.newMedals, []);
  assert.equal(db.finalMonth, false);
  // 大作戦の月で勝利すると historyGain が MAJOR_OPS の値と一致する
  // （改変度ゲートが掛からない通算出撃で確認する。ゲートの境界は別テストで固定）
  const z = G.createState({ faction: 'zeon', seed: 42 });
  z.monthIdx = 3; z.sorties = 10;
  for (const k in z.stats) z.stats[k] = 100;
  z.unit = G.unitFor('zeon', 3, 7, 20); z.supply = 90; z.morale = 90;
  const f = G.tacticalAuto(z, G.createTactical(z));
  assert.equal(f.result.outcome, 'victory');
  const dbz = G.missionDebrief(z);
  assert.equal(dbz.historyGain, G.MAJOR_OPS[3].history);
  assert.equal(dbz.outcome, 'victory');
  assert.ok(dbz.title.includes('ルウム戦役'));
  // 古いセーブ（historyGain / newMedals を持たない lastResult）でも落ちず 0 / [] で受ける
  const legacy = G.createState({ seed: 5 });
  G.resolveEncounter(legacy, 'front');
  delete legacy.lastResult.historyGain; delete legacy.lastResult.newMedals;
  const dbl = G.missionDebrief(legacy);
  assert.equal(dbl.historyGain, 0);
  assert.deepEqual(dbl.newMedals, []);
});

test('戦闘で昇進するとデブリーフィングに新階級と新規勲章が載る（UI改善第2弾・項目3）', () => {
  const s = G.createState({ faction: 'zeon', seed: 99 });
  s.stats.pilot = 90; s.stats.shoot = 90;
  s.merit = 24; // 伍長（rankIdx 2・必要功績25）まであと1。どの結果でも功績+2以上で昇進する
  const r = G.resolveEncounter(s, 'front');
  assert.equal(r.result.promoted, true);
  assert.ok(s.rankIdx >= 2);
  const db = G.missionDebrief(s);
  assert.equal(db.promoted, true);
  assert.equal(db.rank, G.rankName(s));
  assert.ok(db.newMedals.includes('功績章'), '今回授与された勲章だけが載る: ' + db.newMedals);
});

test('通常任務の撤退はデブリーフィングでも撤退と表示される（レビュー修正）', () => {
  const s = G.createState({ faction: 'fed', seed: 5 });
  const r = G.resolveEncounter(s, 'retreat');
  assert.equal(r.result.outcome, 'retreat');
  const db = G.missionDebrief(s);
  assert.equal(db.outcome, 'retreat');
  assert.equal(db.outcomeLabel, '撤退');
  assert.ok(db.summary.includes('撤退'), '本文と見出しが矛盾しない');
});

test('訓練・整備のメッセージは上限クランプ後の実変化量と一致する（レビュー修正）', () => {
  // 操縦100（上限）で訓練しても、メッセージは「0上がった」になり変化チップと食い違わない
  const s = G.createState({ seed: 4 });
  s.stats.pilot = 100;
  const rt = G.dailyAction(s, 'training');
  assert.equal(rt.ok, true);
  assert.ok(rt.message.includes('操縦が0上がった'), rt.message);
  // 機体状態100（上限）で整備しても、メッセージは「0回復した」になる
  const t = G.createState({ seed: 4 });
  t.unit.condition = 100; t.supply = 100;
  const rm = G.dailyAction(t, 'maintenance');
  assert.equal(rm.ok, true);
  assert.ok(rm.message.includes('状態が0回復した'), rm.message);
});

test('戦術SLGの戦場種別は作戦に対応する（UI改善第2弾・項目5）', () => {
  const fieldOf = m => { const s = G.createState({ seed: 1 }); s.monthIdx = m; return G.createTactical(s).field; };
  assert.equal(fieldOf(3), 'space', 'ルウム戦役は宇宙');
  assert.equal(fieldOf(7), 'ground', '地球降下作戦の余波は地表');
  assert.equal(fieldOf(11), 'ground', 'オデッサ攻防は地表');
  assert.equal(fieldOf(15), 'space', '最終決戦は宇宙');
});

test('UI改善第2弾の配線がある（片山テストプレイ指摘 2026-12-19 第2弾）', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // 1. 日常行動のフィードバック（行動直下の強調表示・変化チップ・失敗理由）
  assert.ok(html.includes('id="action-feedback"'), 'フィードバックの置き場がある');
  assert.ok(src.includes('lastFeedback'), '直近の行動結果を保持する');
  assert.ok(src.includes('actionChanges(before)'), '実行前後の差分から変化を組み立てる');
  assert.ok(src.includes('class="feedback '), 'フィードバックの枠を描画する');
  assert.ok(css.includes('.feedback.ok{') && css.includes('.feedback.ng{') && css.includes('.chip{'), '成功/失敗のスタイルとチップがある');
  // 2+3. デブリーフィングと翌月への導線（出撃後にデブリーフィングへスクロール誘導）
  assert.ok(src.includes('missionDebrief(state)'), 'デブリーフィングを生成して表示する');
  assert.ok(src.includes('id="debrief"'), 'デブリーフィングのパネルがある');
  assert.ok(src.includes('next-month-btn'), '翌月ボタンを強調表示する');
  assert.ok(src.includes("d.scrollIntoView({ behavior:'smooth', block:'start' })"), '出撃後にデブリーフィングへ誘導する');
  assert.ok(css.includes('.debrief{') && css.includes('.debrief-outcome.victory{'), 'デブリーフィングのスタイルがある');
  // 4. 人生記録とセーブの折りたたみ（デフォルト閉。戦死・終戦時のみ自動で開く）
  assert.ok(html.includes('<details id="records-fold" class="fold"><summary>人生記録</summary>'), '人生記録が折りたたみになっている');
  assert.ok(html.includes('<details id="save-fold" class="fold"><summary>セーブ</summary>'), 'セーブが折りたたみになっている');
  assert.ok(!html.includes('id="records-fold" class="fold" open') && !html.includes('id="save-fold" class="fold" open'), '折りたたみはデフォルト閉');
  assert.ok(src.includes("state.phase==='dead' || state.phase==='ended'"), '戦死・終戦時に人生記録を自動で開く');
  assert.ok(css.includes('details.fold>summary{'), '折りたたみの見出しスタイルがある');
  // 5. 戦術SLGの見た目（戦場背景・コマのHPバー・自機タグ）
  assert.ok(src.includes('battle.field'), '戦場種別を盤面描画に使う');
  assert.ok(src.includes('piece-hp'), 'コマにHPミニバーを描く');
  assert.ok(src.includes('piece-tag'), '自機タグを描く');
  assert.ok(src.includes('u.name.length<=3? u.name: u.name.slice(0,2)'), '敵機A/B/C の識別文字まで表示する');
  assert.ok(src.includes('lastFeedback=null; /* 出撃後は日常行動フィードバックを残さない'), '出撃後にフィードバックを消す');
  assert.ok(src.includes('closeFolds()'), 'ロード・新規開始で折りたたみを初期状態へ戻す');
  assert.ok(css.includes('.board.field-space{') && css.includes('.board.field-ground{'), '戦場背景のスタイルがある');
  assert.ok(css.includes('.piece-hp{') && css.includes('.cell.is-player{'), 'コマ表示のスタイルがある');
});

test('パーソナルカラー適用後も機体絵のベース名が引ける（片山指摘 2026-12-19 第3弾・項目2）', () => {
  const s = G.createState({ faction:'zeon', seed:2 });
  const base = s.unit.name;
  s.merit = 25;
  assert.equal(G.dailyAction(s, 'paint').ok, true);
  assert.notEqual(s.unit.name, base); // 表示名には「（○○の専用機）」が付く
  assert.equal(G.unitBaseName(s.unit.name), base); // 絵の照合はベース名でできる
  // 新型機受領でサフィックスが付け直されてもベース名が引ける
  const s2 = G.createState({ faction:'zeon', seed:2 });
  s2.customPaint = true; s2.monthIdx = 5; s2.missionDone = true;
  G.advanceMonth(s2);
  assert.ok(s2.unit.name.includes('の専用機'));
  assert.equal(G.unitBaseName(s2.unit.name), '改良型モビルスーツ');
  // サフィックスなしの名前はそのまま
  assert.equal(G.unitBaseName('試作型モビルスーツ'), '試作型モビルスーツ');
});

test('出撃方針の説明が実装の数値と一致する（第3弾・項目3）', () => {
  const s = G.createState({ seed:11 });
  s.stats.wit = 40; s.stats.command = 40;
  const cs = G.encounterChoices(s);
  assert.deepEqual(cs.map(c => c.id), ['front', 'flank', 'support', 'retreat']);
  const front = cs.find(c => c.id === 'front'), flank = cs.find(c => c.id === 'flank');
  const support = cs.find(c => c.id === 'support'), retreat = cs.find(c => c.id === 'retreat');
  assert.equal(front.bonus, 0);
  assert.ok(Math.abs(flank.bonus - 40 * 0.2) < 1e-9, '奇襲ボーナスは知略×0.2');
  assert.ok(Math.abs(support.bonus - 40 * 0.25) < 1e-9, '援護ボーナスは指揮×0.25');
  assert.ok(flank.desc.includes('+8'), '奇襲の説明に現在のボーナス値が出る');
  assert.ok(support.desc.includes('+10'), '援護の説明に現在のボーナス値が出る');
  assert.ok(flank.desc.includes('被害'), '奇襲の説明に被害増のリスクが出る');
  assert.ok(support.desc.includes('被害'), '援護の説明に被害減が出る');
  assert.ok(front.desc.includes('功績8'), '正面の説明に勝利時の功績が出る');
  assert.ok(retreat.desc.includes('功績は2') && retreat.desc.includes('最大12'), '撤退の説明に功績と被害上限が出る');
  const s3 = G.createState({ seed:11 }); // 指揮の初期値15 → 援護ボーナスは 15×0.25=3.75
  assert.ok(G.encounterChoices(s3).find(c => c.id === 'support').desc.includes('+3.75'), 'ボーナス表示は小数第2位まで正確（レビュー修正）');
});

test('進路情報：条件・現在の適性・磨き要否が分かる（第3弾・項目4/5）', () => {
  const s = G.createState({ seed:11 });
  assert.equal(G.careerInfo(s).available, false); // 序盤は選べない
  s.monthIdx = 10; s.career.captain = 7;
  const ci = G.careerInfo(s);
  assert.equal(ci.available, true);
  assert.equal(ci.paths.length, 3);
  assert.equal(ci.line, G.CAREER_APTITUDE_LINE, '適性の目安ラインが表示情報に出る（決定1-A）');
  for (const p of ci.paths) {
    assert.equal(p.polishNeeded, false, p.id + ' の進路磨きは必須ではない（ソフトゲートでも必須にはしない）');
    assert.ok(p.requirement.includes('目安ライン'), p.id + ' の条件表示にソフトゲートの目安が出る');
    assert.ok(p.assignmentModeLabel.length > 0, p.id + ' の配属区分（通常/見習い）が出る');
    assert.ok(p.merit.includes('専用行動'), p.id + ' のメリットに固有解放（専用行動）が出る');
    assert.ok(p.merit.length > 0 && p.demerit.length > 0, p.id + ' のメリット/デメリット表示');
    assert.ok(p.polish.length > 0, p.id + ' の磨き説明');
  }
  assert.equal(ci.paths.find(p => p.id === 'captain').aptitude, 7); // 現在の適性がそのまま出る
  assert.ok(ci.note.includes('必須ではない'));
  // エンディング名は determineEnding の基礎名と一致する
  const s2 = G.createState({ seed:11 }); s2.monthIdx = 12;
  G.chooseCareer(s2, 'politician');
  assert.ok(G.determineEnding(s2).includes(ci.paths.find(p => p.id === 'politician').ending));
});

test('UI改善第3弾の配線がある（片山テストプレイ指摘 2026-12-19 第3弾）', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // 1. 人生記録は記録・セーブ関連より下（DOM順: log → save-zone → records-fold）
  const iLog = html.indexOf('id="log"'), iSave = html.indexOf('save-zone'), iRec = html.indexOf('id="records-fold"');
  assert.ok(iLog > -1 && iSave > iLog && iRec > iSave, '人生記録が記録・セーブ関連より下にある');
  // 2. 機体絵はベース名で引き、塗装時は色見本と色枠で色味を併記する
  assert.ok(src.includes('UNIT_ART[unitBaseName(unit.name)]'), '機体絵をベース名で引く');
  assert.ok(src.includes('color-chip'), 'パーソナルカラーの色見本を併記する');
  assert.ok(src.includes("state.customPaint, state.color"), '塗装時に色を絵へ反映する');
  assert.ok(css.includes('.color-chip{'), '色見本のスタイルがある');
  // 3. 方針ボタンは encounterChoices の説明付きで描く
  assert.ok(src.includes('encounterChoices(state).map'), '方針ボタンを説明付きで描画する');
  // 4+5. 進路は careerInfo（条件・適性・メリット/デメリット・磨き）で描く
  assert.ok(src.includes('careerInfo(state)'), '進路情報を生成して表示する');
  assert.ok(src.includes('現在の適性'), '現在の適性を表示する');
  assert.ok(src.includes("state.phase!=='dead' && state.phase!=='ended'"), '戦死・終戦後は進路カードを出さない（レビュー修正）');
  assert.ok(src.includes('メリット：') && src.includes('デメリット：'), 'メリット/デメリットを表示する');
  assert.ok(css.includes('.career-card{'), '進路カードのスタイルがある');
});

test('後方勤務で通常月を進められる（決定3-A）', () => {
  const s = G.createState({ faction:'fed', seed:31 });
  assert.equal(G.rearDutyAvailable(s), true);
  const meritBefore = s.merit, warBefore = s.warScore, moneyBefore = s.money;
  const r = G.rearDuty(s, 'fleet');
  assert.equal(r.ok, true);
  assert.equal(s.missionDone, true);
  assert.equal(s.career.captain, 1, '艦務勤務で艦長適性+1');
  assert.equal(s.money, moneyBefore + 10);
  assert.equal(s.merit, meritBefore, '後方勤務では功績は得られない（機会費用）');
  assert.equal(s.warScore, warBefore, '後方勤務では戦況は動かない');
  assert.equal(s.sorties, 0, '後方勤務は出撃回数に数えない');
  const db = G.missionDebrief(s);
  assert.equal(db.rear, true); assert.equal(db.outcomeLabel, '後方勤務'); assert.equal(db.moneyGain, 10);
  assert.equal(G.advanceMonth(s).ok, true, '後方勤務でも月を進められる');
  assert.equal(s.monthIdx, 1);
  // 大作戦の月は後方勤務不可（出撃必須のまま）
  const s2 = G.createState({ faction:'fed', seed:31 }); s2.monthIdx = 3;
  assert.equal(G.rearDutyAvailable(s2), false);
  assert.equal(G.rearDuty(s2, 'fleet').ok, false);
  assert.equal(s2.missionDone, false);
  // 最終月も不可
  const s3 = G.createState({ faction:'fed', seed:31 }); s3.monthIdx = 15;
  assert.equal(G.rearDuty(s3, 'fleet').ok, false);
  // 休養・交流当番: 信頼60以上の仲間がいると成果が上がる（信頼の実利化）
  const s4 = G.createState({ faction:'zeon', seed:31 });
  s4.people[0].trust = 60;
  const t0 = s4.people[1].trust;
  assert.equal(G.rearDuty(s4, 'support-duty').ok, true);
  assert.equal(s4.people[1].trust, t0 + 3, '信頼の厚い仲間がいると当番の信頼上昇が+3になる');
});

test('進路のソフトゲート（決定1-A）: 適性ライン・推薦・見習い', () => {
  // 適性ライン到達 → 通常配属
  const a = G.createState({ seed:41 }); a.monthIdx = 10; a.career.special = G.CAREER_APTITUDE_LINE;
  assert.equal(G.careerGate(a, 'special').mode, 'full');
  const ra = G.chooseCareer(a, 'special');
  assert.equal(ra.ok, true); assert.equal(a.flags.careerMode, 'full');
  assert.equal(a.assignment, '特殊部隊');
  // 推薦（信頼50以上の仲間）→ 通常配属
  const b = G.createState({ seed:41 }); b.monthIdx = 10; b.people[0].trust = 50;
  const gb = G.careerGate(b, 'captain');
  assert.equal(gb.mode, 'full'); assert.equal(gb.via, 'recommendation');
  assert.equal(gb.recommender, b.people[0].name);
  // どちらもなし → 見習い配属（選ぶこと自体はできる。詰みにしない）
  const c = G.createState({ seed:41 }); c.monthIdx = 10;
  assert.equal(G.careerGate(c, 'politician').mode, 'apprentice');
  const rc = G.chooseCareer(c, 'politician');
  assert.equal(rc.ok, true); assert.equal(c.flags.careerMode, 'apprentice');
  assert.ok(c.assignment.includes('見習い'));
});

test('進路の固有解放（専用行動）は選択後に使え、見習いは効果が弱まる（決定1-A）', () => {
  const s = G.createState({ seed:43 }); s.monthIdx = 10;
  assert.equal(G.dailyAction(s, 'recon').ok, false, '進路未選択では専用行動は使えない');
  s.career.special = 20;
  G.chooseCareer(s, 'special');
  const m0 = s.merit;
  assert.equal(G.dailyAction(s, 'recon').ok, true);
  assert.equal(s.merit, m0 + 2, '通常配属の偵察任務は功績+2');
  const c = G.createState({ seed:43 }); c.monthIdx = 10;
  G.chooseCareer(c, 'special'); // 適性0・推薦なし → 見習い
  const cm = c.merit;
  assert.equal(G.dailyAction(c, 'recon').ok, true);
  assert.equal(c.merit, cm + 1, '見習い配属の偵察任務は功績+1');
  // 艦長: 部下指導で仲間全員の信頼が上がる
  const cap = G.createState({ seed:43 }); cap.monthIdx = 10; cap.career.captain = 15;
  G.chooseCareer(cap, 'captain');
  const t0 = cap.people[0].trust;
  assert.equal(G.dailyAction(cap, 'brief').ok, true);
  assert.equal(cap.people[0].trust, t0 + 3);
  // 政治家: 裏工作で影響力が上がる
  const pol = G.createState({ seed:43 }); pol.monthIdx = 10; pol.career.politician = 15;
  G.chooseCareer(pol, 'politician');
  const i0 = pol.influence;
  assert.equal(G.dailyAction(pol, 'scheme').ok, true);
  assert.equal(pol.influence, i0 + 3);
});

test('交流の実利化: 模擬戦・贈り物・師事（決定3-A／太閤 #4・#5）', () => {
  const s = G.createState({ seed:47 });
  const rival = s.people.find(p => p.role.includes('ライバル'));
  const rv0 = rival.rivalry;
  assert.equal(G.dailyAction(s, 'mock', rival.id).ok, true);
  assert.ok(rival.rivalry > rv0, '模擬戦でライバル度が増減する（これまで不変だった値の受け皿）');
  // 贈り物: 資金15で好感+6・信頼+2
  const s2 = G.createState({ seed:47 });
  const target = s2.people[0];
  const af0 = target.affection, tr0 = target.trust, money0 = s2.money;
  assert.equal(G.dailyAction(s2, 'gift', target.id).ok, true);
  assert.equal(target.affection, af0 + 6);
  assert.equal(target.trust, tr0 + 2);
  assert.equal(s2.money, money0 - 15);
  const poor = G.createState({ seed:47 }); poor.money = 10;
  assert.equal(G.dailyAction(poor, 'gift', poor.people[0].id).ok, false, '資金不足では贈り物はできない（APも消費しない）');
  assert.equal(poor.ap, 3);
  // 師事: 信頼25未満は不可、以上で役職に応じた能力+3・適性+1
  const s3 = G.createState({ seed:47 });
  const mentor = s3.people.find(p => p.role.includes('整備'));
  assert.equal(G.dailyAction(s3, 'mentor', mentor.id).ok, false, '信頼25未満では師事できない');
  mentor.trust = 30;
  const mech0 = s3.stats.mechanic, sp0 = s3.career.special;
  assert.equal(G.dailyAction(s3, 'mentor', mentor.id).ok, true);
  assert.equal(s3.stats.mechanic, mech0 + 3, '整備系への師事で整備+3');
  assert.equal(s3.career.special, sp0 + 1, '師事で適性も+1');
});

test('恋人成立後の段階イベント3本（決定4-A）', () => {
  const s = G.createState({ seed:53 });
  const p = s.people[0];
  p.affection = 39;
  G.dailyAction(s, 'romance', p.id); // 好感+4〜8で40以上になり成立する
  assert.equal(s.loverId, p.id);
  assert.equal(s.flags.loverEv1, undefined, '成立した回ではイベント1はまだ起きない');
  s.hp = 50;
  G.dailyAction(s, 'romance', p.id);
  assert.equal(s.flags.loverEv1, true, '成立後の最初の恋愛で休息イベントが起きる');
  assert.ok(s.hp > 50, '休息イベントで体力が回復する');
  // 2本目: 8か月目以降・負傷ありで見舞い
  s.monthIdx = 9; s.ap = 3; s.injury = 30; s.hp = 60;
  G.dailyAction(s, 'romance', p.id);
  assert.equal(s.flags.loverEv2, true, '終盤の負傷時に見舞いイベントが起きる');
  assert.ok(s.injury < 30, '見舞いイベントで負傷が軽くなる');
  // 3本目: 14か月目以降で約束（flags.promise は0083間章の判定材料）
  s.monthIdx = 14; s.ap = 3;
  G.dailyAction(s, 'romance', p.id);
  assert.equal(s.flags.loverEv3, true);
  assert.equal(s.flags.promise, true);
});

test('セーブv1互換: 新フィールドは flags と任意項目で持ち、旧形式も読める', () => {
  const s = G.createState({ seed:59 });
  s.monthIdx = 10; s.career.captain = 12;
  G.chooseCareer(s, 'captain');
  assert.deepEqual(G.validateSave(s), []);
  const parsed = G.parseState(G.serializeState(s));
  assert.equal(parsed.flags.careerMode, 'full', '配属区分は flags 内で持つ（v1のまま）');
  assert.equal(parsed.people[0].likes, s.people[0].likes);
  // 旧セーブ（people.likes フィールドなし）も検証を通り、贈り物が動く
  const old = JSON.parse(G.serializeState(G.createState({ seed:59 })));
  for (const p of old.people) delete p.likes;
  assert.deepEqual(G.validateSave(old), []);
  const s2 = G.parseState(JSON.stringify(old));
  assert.equal(G.dailyAction(s2, 'gift', s2.people[0].id).ok, true);
});

test('仕様決定（1-A/3-A/4-A）のUI配線がある（2026-12-19）', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(src.includes('data-duty'), '後方勤務ボタンを描画する');
  assert.ok(src.includes('rearDuty(state'), '後方勤務の実行を配線する');
  assert.ok(src.includes('!a.career || state.flags.careerPath===a.career'), '専用行動は進路選択時だけ表示する');
  assert.ok(src.includes('配属区分'), '進路カードに配属区分を表示する');
  assert.ok(src.includes('db.rear'), 'デブリーフィングが後方勤務を表示する');
  assert.ok(src.includes('p.likes'), '人物の好みを表示する');
  assert.ok(css.includes('.rear-duty{'), '後方勤務エリアのスタイルがある');
  assert.ok(css.includes('.debrief-outcome.rear{'), '後方勤務デブリーフィングのスタイルがある');
});

test('後方勤務の残り2種と境界（レビュー指摘の追加）', () => {
  // 政策補佐: 政治家適性+1・影響力+2・資金は動かない
  const s = G.createState({ faction:'fed', seed:61 });
  const r = G.rearDuty(s, 'policy');
  assert.equal(r.ok, true);
  assert.equal(s.career.politician, 1); assert.equal(s.influence, 2);
  assert.equal(G.missionDebrief(s).moneyGain, 0, '政策補佐は資金収入なし');
  // 二重実行はできない
  assert.equal(G.rearDuty(s, 'fleet').ok, false, '任務完了後の後方勤務は不可');
  // 休養・交流当番: 信頼60以上の仲間がいなければ信頼+2
  const s2 = G.createState({ faction:'fed', seed:61 });
  const t0 = s2.people[0].trust, f0 = s2.fatigue = 40;
  assert.equal(G.rearDuty(s2, 'support-duty').ok, true);
  assert.equal(s2.people[0].trust, t0 + 2);
  assert.equal(s2.fatigue, f0 - 15);
});

test('進路ゲートの境界と見習いの専用行動（レビュー指摘の追加）', () => {
  // 適性9（ライン未満）・信頼49（推薦未満）では見習い
  const s = G.createState({ seed:67 }); s.monthIdx = 10;
  s.career.special = G.CAREER_APTITUDE_LINE - 1; s.people[0].trust = 49;
  assert.equal(G.careerGate(s, 'special').mode, 'apprentice');
  // 戦死した仲間は推薦者にならない
  s.people[0].trust = 80; s.people[0].alive = false;
  assert.equal(G.careerGate(s, 'special').mode, 'apprentice', '戦死者は推薦できない');
  // 見習いの部下指導は信頼+1、裏工作は影響力+2
  const cap = G.createState({ seed:67 }); cap.monthIdx = 10;
  G.chooseCareer(cap, 'captain');
  const t0 = cap.people[0].trust;
  assert.equal(G.dailyAction(cap, 'brief').ok, true);
  assert.equal(cap.people[0].trust, t0 + 1, '見習いの部下指導は信頼+1');
  const pol = G.createState({ seed:67 }); pol.monthIdx = 10;
  G.chooseCareer(pol, 'politician');
  assert.equal(G.dailyAction(pol, 'scheme').ok, true);
  assert.equal(pol.influence, 2, '見習いの裏工作は影響力+2');
  // 旧セーブ相当（careerPath のみ・careerMode なし）は通常配属扱いで専用行動が効く
  const old = G.createState({ seed:67 }); old.monthIdx = 10;
  old.flags.careerPath = 'special';
  const m0 = old.merit;
  assert.equal(G.dailyAction(old, 'recon').ok, true);
  assert.equal(old.merit, m0 + 2, 'careerMode 欠落時は通常配属の効果');
});

test('模擬戦の勝敗と師事の相手別効果（レビュー指摘の追加）', () => {
  // 圧倒的に強ければ勝って功績+2・競争+4
  const win = G.createState({ seed:71 });
  win.stats.pilot = 100; win.stats.shoot = 100; win.stats.melee = 100;
  const rival = win.people.find(p => p.role.includes('ライバル'));
  const rv0 = rival.rivalry, m0 = win.merit;
  assert.equal(G.dailyAction(win, 'mock', rival.id).ok, true);
  assert.equal(win.merit, m0 + 2); assert.equal(rival.rivalry, rv0 + 4);
  // 弱ければ敗れて操縦+1・競争+6
  const lose = G.createState({ seed:71 });
  lose.stats.pilot = 0; lose.stats.shoot = 0; lose.stats.melee = 0;
  const rival2 = lose.people.find(p => p.role.includes('ライバル'));
  rival2.rivalry = 95;
  assert.equal(G.dailyAction(lose, 'mock', rival2.id).ok, true);
  assert.equal(lose.stats.pilot, 1); assert.equal(rival2.rivalry, 100);
  // 師事: ジオンの中隊長（オルグ）は政治+3・政治家適性+1（派閥色の強い相手）
  const z = G.createState({ faction:'zeon', seed:71 });
  const org = z.people.find(p => p.name === 'オルグ・ゼイン');
  org.trust = 50;
  const pol0 = z.stats.politics, apt0 = z.career.politician;
  assert.equal(G.dailyAction(z, 'mentor', org.id).ok, true);
  assert.equal(z.stats.politics, pol0 + 3);
  assert.equal(z.career.politician, apt0 + 1);
});

test('恋人イベントは二重発火しない（レビュー指摘の追加）', () => {
  const s = G.createState({ seed:73 });
  const p = s.people[0];
  p.affection = 45; p.trust = 30;
  s.loverId = p.id; p.romance = true;
  const r1 = G.dailyAction(s, 'romance', p.id);
  assert.ok(r1.message.includes('休暇を共に過ごした'), '1回目は休息イベント');
  const r2 = G.dailyAction(s, 'romance', p.id);
  assert.ok(r2.message.includes('穏やかな時間'), '2回目は通常の恋愛に戻る（イベントは1回だけ）');
  const evCount = s.log.filter(l => l.text.includes('恋人イベント')).length;
  assert.equal(evCount, 1);
});

test('恋人成立は交流・贈り物でも起き、成立イベントの場面が返る（第5弾・項目1）', () => {
  // 旧仕様では成立判定が恋愛行動の中にしか無く、交流/贈り物で好感100でも恋人にならなかった（再現確認済み）
  const viaSocial = G.createState({ seed: 101 });
  const ps = viaSocial.people[0]; ps.affection = 39;
  const rs = G.dailyAction(viaSocial, 'social', ps.id);
  assert.equal(viaSocial.loverId, ps.id, '交流で好感40以上になれば恋人が成立する');
  assert.ok(rs.message.includes('想いを告げた'), '成立イベント（告白の場面）がメッセージに出る: ' + rs.message);
  assert.ok(rs.message.includes('恋人になった'), '成立したことが文面で分かる');
  assert.equal(viaSocial.flags.loverSince, 0, '成立した月が flags に残る');
  assert.ok(viaSocial.log.some(l => l.text.includes('恋人になった')), '人生の記録（ログ）にも残る');
  // 贈り物経由でも成立する
  const viaGift = G.createState({ seed: 102 });
  const pg = viaGift.people[0]; pg.affection = 35; viaGift.money = 100;
  const rg = G.dailyAction(viaGift, 'gift', pg.id);
  assert.equal(viaGift.loverId, pg.id, '贈り物で好感40以上になれば恋人が成立する');
  assert.ok(rg.message.includes('恋人になった'));
  // 好感40未満では成立しない
  const low = G.createState({ seed: 103 });
  const pl = low.people[0]; pl.affection = 30; low.money = 100;
  G.dailyAction(low, 'gift', pl.id);
  assert.equal(low.loverId, null, '好感40未満では成立しない');
  // 成立後イベントは、交流経由で成立しても恋愛で進む
  viaSocial.ap = 3;
  G.dailyAction(viaSocial, 'romance', ps.id);
  assert.equal(viaSocial.flags.loverEv1, true, '交流経由の成立でも段階イベントが起きる');
});

test('恋人がいる状態で別人へ恋愛すると、進展しない理由が表示される（第5弾・項目1）', () => {
  const s = G.createState({ seed: 104 });
  const p1 = s.people[0], p2 = s.people[1];
  p1.affection = 50;
  G.dailyAction(s, 'romance', p1.id);
  assert.equal(s.loverId, p1.id);
  p2.affection = 60;
  const r = G.dailyAction(s, 'romance', p2.id);
  assert.equal(s.loverId, p1.id, '恋人は乗り換わらない');
  assert.ok(r.message.includes('すでに' + p1.name + 'と恋人だ'), '理由が表示される: ' + r.message);
});

test('恋人イベントの案内（loverEventHint）は発火条件と一致する（第5弾・項目1）', () => {
  const s = G.createState({ seed: 105 });
  const p = s.people[0];
  assert.equal(G.loverEventHint(s, p), '', '恋人でなければ案内は出ない');
  s.loverId = p.id; p.romance = true;
  assert.ok(G.loverEventHint(s, p).includes('休息'), '最初は休息イベントが案内される');
  s.flags.loverEv1 = true;
  assert.ok(G.loverEventHint(s, p).includes('見舞い'), '休息の次は見舞い');
  s.flags.loverEv2 = true;
  assert.ok(G.loverEventHint(s, p).includes('約束'), '見舞いの次は約束（時期の案内つき）');
  s.monthIdx = 14;
  assert.ok(G.loverEventHint(s, p).includes('約束'), '12月以降も約束が案内される');
  s.flags.loverEv3 = true;
  assert.ok(G.loverEventHint(s, p).includes('すべて経験した'), '全て終えたら完了の案内');
  // 優先順位: 12月以降で休息が未経験でも、発火順（約束が先）に合わせて約束が案内される
  const s2 = G.createState({ seed: 106 });
  const q = s2.people[0];
  s2.loverId = q.id; q.romance = true; s2.monthIdx = 14;
  assert.ok(G.loverEventHint(s2, q).includes('約束'), '終盤は約束が先に案内される（実装の優先順位どおり）');
});

test('影響力の使い所: 働きかけと進言（連邦でも消費できる）（第5弾・項目2）', () => {
  // 旧仕様では影響力の消費はジオンの補給調達だけだった
  const s = G.createState({ faction: 'fed', seed: 107 });
  s.influence = 10; s.supply = 50;
  const r1 = G.dailyAction(s, 'lobby');
  assert.equal(r1.ok, true, '連邦でも働きかけができる');
  assert.equal(s.influence, 6, '影響力-4');
  assert.equal(s.supply, 59, '補給+9');
  const r2 = G.dailyAction(s, 'petition');
  assert.equal(r2.ok, true);
  assert.equal(s.influence, 0, '影響力-6');
  assert.equal(s.merit, 4, '功績+4（第6弾で引き上げ）');
  assert.equal(s.favor, 13, '好感+3');
  // 影響力不足では失敗し、APも影響力も消費しない
  const poor = G.createState({ faction: 'fed', seed: 108 });
  poor.influence = 3;
  const rf = G.dailyAction(poor, 'lobby');
  assert.equal(rf.ok, false); assert.equal(poor.ap, 3); assert.equal(poor.influence, 3);
  const rf2 = G.dailyAction(poor, 'petition');
  assert.equal(rf2.ok, false); assert.equal(poor.ap, 3);
  // 補給満タンでは働きかけできない
  const full = G.createState({ faction: 'zeon', seed: 109 });
  full.influence = 20; full.supply = 100;
  assert.equal(G.dailyAction(full, 'lobby').ok, false);
  assert.equal(full.influence, 20, '失敗時は消費しない');
});

test('整備は補給を消費せず、回復量は整備の腕で変わり、補給0でも立て直せる（第5弾・項目3）', () => {
  const s = G.createState({ faction: 'zeon', seed: 110 });
  s.unit.condition = 0; s.supply = 50; s.stats.mechanic = 15;
  const r = G.dailyAction(s, 'maintenance');
  assert.equal(r.ok, true);
  assert.equal(s.supply, 50, '整備では補給を消費しない');
  assert.ok(s.unit.condition > 0, '整備で機体状態が回復する');
  // 腕の差が回復量に出る（同条件・同種）
  const low = G.createState({ faction: 'zeon', seed: 110 });
  low.unit.condition = 0; low.supply = 50; low.stats.mechanic = 10;
  G.dailyAction(low, 'maintenance');
  const high = G.createState({ faction: 'zeon', seed: 110 });
  high.unit.condition = 0; high.supply = 50; high.stats.mechanic = 90;
  G.dailyAction(high, 'maintenance');
  assert.ok(high.unit.condition > low.unit.condition, '整備が高いほど回復量が大きい: ' + low.unit.condition + ' -> ' + high.unit.condition);
  // 補給0でも、腕があれば回復する（詰まない）
  // 2026-12-19 戦死率調整で回復式は 4 + 整備×0.10 + 補給×0.03 に弱体化（旧: 10 + 整備×0.25 + 補給×0.12）。
  // 整備90・補給0では 4+9=13 回復する。「補給0でも腕で回復する」性質自体は維持する。
  const dry = G.createState({ faction: 'zeon', seed: 110 });
  dry.unit.condition = 0; dry.supply = 0; dry.stats.mechanic = 90;
  G.dailyAction(dry, 'maintenance');
  assert.equal(dry.unit.condition, 13, '補給0・整備90の回復量は新式で13: ' + dry.unit.condition);
});

test('整備の腕が仲間と機体被害に効く（第5弾・項目3）', () => {
  // 戦術SLG: 僚機HPに整備×0.25が加わる
  const a = G.createState({ faction: 'fed', seed: 111 }); a.monthIdx = 3; a.stats.mechanic = 0;
  const b = G.createState({ faction: 'fed', seed: 111 }); b.monthIdx = 3; b.stats.mechanic = 100;
  const allyA = G.createTactical(a).units.find(u => u.id === 'ally1');
  const battleB = G.createTactical(b);
  const allyB = battleB.units.find(u => u.id === 'ally1');
  assert.equal(allyB.hp - allyA.hp, 25, '整備100で僚機HP+25');
  assert.ok(battleB.log.some(l => l.includes('僚機HP+25')), '戦術ログにも整備の効果が出る');
  // 局面戦闘: 整備100で機体被害が10軽減される（同種・同条件の比較）
  const c = G.createState({ faction: 'zeon', seed: 3 }); c.stats.mechanic = 0;
  const rc = G.resolveEncounter(c, 'front');
  const d = G.createState({ faction: 'zeon', seed: 3 }); d.stats.mechanic = 100;
  const rd = G.resolveEncounter(d, 'front');
  assert.equal(rc.result.unitDamage - rd.result.unitDamage, 10, '整備100で機体被害-10: ' + rc.result.unitDamage + ' -> ' + rd.result.unitDamage);
});

test('資金の使い所: 奢り・追加整備・特別教練（第5弾・項目4）', () => {
  // 旧仕様の資金消費は補給調達（30）と贈り物（15）だけだった
  const s = G.createState({ faction: 'fed', seed: 112 });
  s.money = 200;
  const trustBefore = s.people.map(p => p.trust);
  const r1 = G.dailyAction(s, 'treat');
  assert.equal(r1.ok, true);
  assert.equal(s.money, 180, '奢りで資金-20');
  assert.ok(s.people.every((p, i) => p.trust === trustBefore[i] + 3), '全員の信頼+3');
  // 追加整備は補給に依存せず回復する
  s.unit.condition = 10; s.supply = 0;
  const r2 = G.dailyAction(s, 'tuning');
  assert.equal(r2.ok, true);
  assert.equal(s.money, 140, '追加整備で資金-40');
  assert.equal(s.unit.condition, 50, '補給0でも機体状態+40');
  // 特別教練は操縦・射撃が確実に伸びる
  const pilotBefore = s.stats.pilot, shootBefore = s.stats.shoot;
  const r3 = G.dailyAction(s, 'lesson');
  assert.equal(r3.ok, true);
  assert.equal(s.money, 110, '特別教練で資金-30');
  assert.equal(s.stats.pilot, pilotBefore + 2); assert.equal(s.stats.shoot, shootBefore + 2);
  // 資金不足・満全では失敗し、APも資金も消費しない
  const poor = G.createState({ seed: 113 }); poor.money = 10;
  assert.equal(G.dailyAction(poor, 'treat').ok, false);
  assert.equal(G.dailyAction(poor, 'tuning').ok, false);
  assert.equal(G.dailyAction(poor, 'lesson').ok, false);
  assert.equal(poor.ap, 3); assert.equal(poor.money, 10);
  const full = G.createState({ seed: 114 }); full.money = 100; full.unit.condition = 100;
  assert.equal(G.dailyAction(full, 'tuning').ok, false, '機体状態が万全なら追加整備はできない');
  assert.equal(full.money, 100);
});

test('UI改善第5弾の配線がある（片山テストプレイ指摘 2026-12-19 第5弾）', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  for (const id of ['lobby', 'petition', 'treat', 'tuning', 'lesson']) {
    assert.ok(src.includes("id:'" + id + "'"), '新行動 ' + id + ' が定義されている');
  }
  assert.ok(src.includes('tryEstablishLover(state, p)'), '成立判定が交流・贈り物・恋愛の各経路から呼ばれる');
  assert.ok(src.includes('loverEventHint(state, p)'), '人物欄に恋人イベントの案内が出る');
  assert.ok(css.includes('.lover-hint'), '恋人イベント案内のスタイルがある');
  // 行動の説明（desc）と実装の数値が食い違わないこと
  const lobby = G.DAILY_ACTIONS.find(a => a.id === 'lobby');
  assert.ok(lobby.desc.includes('影響力4') && lobby.desc.includes('補給+9'));
  const tuning = G.DAILY_ACTIONS.find(a => a.id === 'tuning');
  assert.ok(tuning.desc.includes('資金40') && tuning.desc.includes('+40'));
  const petition = G.DAILY_ACTIONS.find(a => a.id === 'petition');
  assert.ok(petition.desc.includes('影響力6') && petition.desc.includes('功績+4'));
  const treat = G.DAILY_ACTIONS.find(a => a.id === 'treat');
  assert.ok(treat.desc.includes('資金20') && treat.desc.includes('信頼+3'));
  const lesson = G.DAILY_ACTIONS.find(a => a.id === 'lesson');
  assert.ok(lesson.desc.includes('資金30') && lesson.desc.includes('射撃+2'));
  const maintenance = G.DAILY_ACTIONS.find(a => a.id === 'maintenance');
  assert.ok(!maintenance.desc.includes('補給-3'), '整備の説明から補給消費が消えている');
});

test('第5弾の境界: 奢りでは成立せず、終盤の成立は約束へ進まず、進言で昇進する（レビュー指摘の追加）', () => {
  // 奢り（集団への働きかけ）では好感が40に届いても恋人は成立しない（意図的な仕様）
  const s = G.createState({ seed: 121 }); s.money = 100;
  const p = s.people[0]; p.affection = 39;
  G.dailyAction(s, 'treat');
  assert.ok(p.affection >= 40, '奢りで好感は40に届く');
  assert.equal(s.loverId, null, '奢りでは恋人は成立しない');
  // 終盤（14か月目）に恋愛で成立した回は、その場で約束イベントへは進まない
  const late = G.createState({ seed: 122 }); late.monthIdx = 14;
  const lp = late.people[0]; lp.affection = 39;
  G.dailyAction(late, 'romance', lp.id);
  assert.equal(late.loverId, lp.id);
  assert.equal(late.flags.loverEv3, undefined, '成立した回では約束イベントは起きない');
  assert.equal(late.flags.promise, undefined);
  // すでに恋人がいる状態で別人へ交流・贈り物をしても、恋人と成立月は変わらない
  const s2 = G.createState({ seed: 123 }); s2.money = 100;
  const a = s2.people[0], b = s2.people[1];
  a.affection = 50; G.dailyAction(s2, 'romance', a.id);
  const since = s2.flags.loverSince;
  b.affection = 60;
  G.dailyAction(s2, 'gift', b.id);
  assert.equal(s2.loverId, a.id, '恋人は変わらない');
  assert.equal(s2.flags.loverSince, since, '成立月も変わらない');
  // 進言の功績+4で昇進することがある
  const s3 = G.createState({ seed: 124 });
  s3.merit = 9; s3.influence = 6; // 次の階級まで功績10
  const r3 = G.dailyAction(s3, 'petition');
  assert.equal(r3.ok, true);
  assert.equal(s3.rankIdx, 1, '進言の功績で昇進する');
  // 機体被害の軽減は負値にならない（元の被害3・整備100 → 0）
  const s4 = G.createState({ faction: 'zeon', seed: 1 }); s4.stats.mechanic = 100;
  const r4 = G.resolveEncounter(s4, 'retreat');
  assert.equal(r4.result.unitDamage, 0, '軽減後も機体被害は0未満にならない');
});

test('進言の効果は功績+4（引き上げ後も専用行動の効率は上回らない）（第6弾・項目1）', () => {
  // 片山「進言の効果はもう少し上げていい。相談して調整して」を受け、仲間AI相談のうえ功績+2→+4へ。
  // 影響力6の蓄積（派閥工作 平均約2.4回）＋進言1回 = 実質約3.4APで+4（約1.18/AP）となり、
  // 進路専用の偵察任務・模擬戦勝利（1APで+2 = 2.0/AP）の効率は依然として上回らないことを固定する。
  const s = G.createState({ faction: 'zeon', seed: 130 });
  s.influence = 6;
  const r = G.dailyAction(s, 'petition');
  assert.equal(r.ok, true);
  assert.equal(s.merit, 4, '功績+4');
  assert.equal(s.influence, 0, '影響力-6（コストは据え置き）');
  assert.ok(r.message.includes('功績+4'), 'メッセージも新しい数値と一致する');
  const petition = G.DAILY_ACTIONS.find(a => a.id === 'petition');
  assert.ok(petition.desc.includes('功績+4・勢力好感+3'), '説明文も実装値と一致する');
});

test('デブリーフィングに戦闘後の現在値（体力・機体状態）が載る（第6弾・項目2）', () => {
  const s = G.createState({ faction: 'fed', seed: 131 });
  G.resolveEncounter(s, 'front');
  const db = G.missionDebrief(s);
  assert.equal(db.hp, s.hp, '体力の現在値（残量表示用）');
  assert.equal(db.unitCondition, s.unit.condition, '機体状態の現在値（残量表示用）');
  // 後方勤務のデブリーフィングでも現在値が取れる
  const s2 = G.createState({ faction: 'fed', seed: 132 });
  G.rearDuty(s2, 'fleet');
  const db2 = G.missionDebrief(s2);
  assert.equal(db2.hp, s2.hp);
  assert.equal(db2.unitCondition, s2.unit.condition);
});

test('勢力好感に実利がある: 進路の通常配属と働きかけの配分に効く（第6弾・項目3）', () => {
  // 旧仕様では state.favor（勢力好感）は増えるだけで、どの判定にも読まれていなかった。
  // 進路ゲート: 適性ライン未達・推薦なしでも、勢力好感40以上なら組織の評価で通常配属になる
  const s = G.createState({ seed: 140 });
  s.favor = 39;
  assert.equal(G.careerGate(s, 'special').mode, 'apprentice', '好感39では見習い');
  s.favor = 40;
  const gate = G.careerGate(s, 'special');
  assert.equal(gate.mode, 'full', '好感40で通常配属');
  assert.equal(gate.via, 'favor', '組織の評価ルート');
  s.monthIdx = 10;
  const chosen = G.chooseCareer(s, 'special');
  assert.equal(chosen.ok, true);
  assert.ok(chosen.message.includes('組織からの評価'), '選択時の表示にも出る: ' + chosen.message);
  const info = G.careerInfo(G.createState({ seed: 140 }));
  assert.ok(info.note.includes('勢力好感'), '進路画面の説明に好感ルートが出る');
  const s40 = G.createState({ seed: 140 }); s40.favor = 40;
  assert.ok(G.careerInfo(s40).paths[0].assignmentModeLabel.includes('組織からの評価'), '配属区分の表示に出る');
  // 働きかけ: 配分は勢力好感25ごとに+1（好感0→+9、50→+11、100→+13）
  const cases = [[0, 9], [24, 9], [25, 10], [50, 11], [100, 13]];
  for (const [favor, gain] of cases) {
    const t = G.createState({ faction: 'fed', seed: 141 });
    t.influence = 10; t.supply = 50; t.favor = favor;
    const r = G.dailyAction(t, 'lobby');
    assert.equal(r.ok, true);
    assert.equal(t.supply, 50 + gain, '好感' + favor + ' で補給+' + gain);
  }
  // 表示名は人物の好感（affection）と混同しないよう「勢力好感」に統一する
  const lobby = G.DAILY_ACTIONS.find(a => a.id === 'lobby');
  assert.ok(lobby.desc.includes('補給+9〜13') && lobby.desc.includes('勢力好感'), '働きかけの説明に好感の効き先が出る');
  const faction = G.DAILY_ACTIONS.find(a => a.id === 'faction');
  assert.ok(faction.desc.includes('勢力好感') && faction.desc.includes('進路の通常配属'), '派閥工作の説明に好感の効き先が出る');
});

test('UI改善第6弾の配線がある（リザルト表示の整理）（片山テストプレイ指摘 2026-12-19 第6弾）', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // 戦果/損害を数値セルでグループ表示し、増減を色分けする
  assert.ok(src.includes('debrief-grid'), 'リザルトの数値グリッドがある');
  assert.ok(src.includes('db-cell'), 'リザルトの数値セルがある');
  assert.ok(src.includes("dbCell('撃破'") && src.includes("dbCell('体力'"), '撃破と体力のセルを表示する');
  assert.ok(src.includes('debrief-highlight'), '昇進・勲章の特記枠がある');
  assert.ok(src.includes('debrief-next'), '翌月への導線の案内がある');
  for (const cls of ['.debrief-grid{', '.db-cell{', '.db-value.gain{', '.db-value.loss{', '.debrief-highlight{', '.debrief.victory{', '.debrief.defeat,']) {
    assert.ok(css.includes(cls), cls + ' のスタイルがある');
  }
});

test('勲章ケース: 定義・授与条件・所持判定が昇進連動の実装と一致する（UI改善案 項目5）', () => {
  const s = G.createState({ faction:'zeon', seed:11 });
  const before = G.medalCase(s);
  assert.equal(before.length, 2);
  assert.deepEqual(before.map(m=>m.name), ['功績章','殊勲章']);
  assert.ok(before.every(m=>!m.owned), '初期状態では未授与');
  assert.equal(before[0].condition, '伍長への昇進時に授与');
  assert.equal(before[1].condition, '少尉への昇進時に授与');
  // 実際に昇進させると、定義どおりの階級で授与され、ケースにも反映される
  s.merit = 30; G.checkPromotion(s);
  assert.equal(s.rankIdx, 2);
  const mid = G.medalCase(s);
  assert.equal(mid[0].owned, true, '伍長昇進で功績章');
  assert.equal(mid[1].owned, false);
  s.merit = 75; G.checkPromotion(s);
  assert.equal(s.rankIdx, 4);
  assert.ok(G.medalCase(s).every(m=>m.owned), '少尉昇進で殊勲章も授与');
  // 連邦でも階級名は同じ表で引ける
  const f = G.createState({ faction:'fed', seed:11 });
  assert.equal(G.medalCase(f)[0].condition, '伍長への昇進時に授与');
});

test('昇進通知: 旧階級→新階級・経過階級・新規勲章・次の階級までの残りが実データと一致する（UI改善案 項目4）', () => {
  const s = G.createState({ faction:'fed', seed:5 });
  // 変化が無ければ通知なし
  assert.equal(G.promotionNotice(s, s.rankIdx, s.medals.length), null);
  // 1回の判定で複数階級上がるケース（功績30: 二等兵→伍長、功績章つき）
  const beforeRank = s.rankIdx, beforeMedals = s.medals.length;
  s.merit = 30; G.checkPromotion(s);
  const n = G.promotionNotice(s, beforeRank, beforeMedals);
  assert.ok(n, '昇進したら通知データが返る');
  assert.equal(n.fromRank, '二等兵'); assert.equal(n.toRank, '伍長');
  assert.equal(n.stepCount, 2); assert.deepEqual(n.steps, ['一等兵','伍長']);
  assert.deepEqual(n.newMedals, ['功績章']);
  assert.equal(n.nextRank, '軍曹'); assert.equal(n.meritToNext, 45 - 30);
  // 最高階級では次の階級が無い
  const t = G.createState({ faction:'zeon', seed:5 });
  const br = t.rankIdx, bm = t.medals.length;
  t.merit = 500; G.checkPromotion(t);
  const top = G.promotionNotice(t, br, bm);
  assert.equal(top.toRank, '少佐'); assert.equal(top.nextRank, null); assert.equal(top.meritToNext, null);
  assert.deepEqual(top.newMedals, ['功績章','殊勲章']);
});

test('新型機受領は advanceMonth の戻り値に性能差つきで載り、受領しない月には載らない（UI改善案 項目4）', () => {
  // ジオン: monthIdx 5→6 で量産型（火力55）→改良型（火力68）へ更新される境界
  const s = G.createState({ faction:'zeon', seed:9 });
  s.monthIdx = 5; s.missionDone = true;
  const oldPower = s.unit.power;
  const r = G.advanceMonth(s);
  assert.equal(r.ok, true);
  assert.ok(r.unitReceived, '受領月は unitReceived が返る');
  assert.equal(r.unitReceived.name, s.unit.name);
  assert.equal(r.unitReceived.oldName, '量産型モビルスーツ');
  assert.equal(r.unitReceived.powerDiff, s.unit.power - oldPower);
  assert.ok(r.unitReceived.powerDiff > 0 && r.unitReceived.armorDiff > 0 && r.unitReceived.speedDiff > 0);
  assert.equal(r.unitReceived.painted, false);
  // 専用カラー塗装済みなら継承フラグが立ち、機体名にも引き継がれる
  const p = G.createState({ faction:'zeon', seed:9 });
  p.customPaint = true; p.unit.name += '（' + p.colorName + 'の専用機）';
  p.monthIdx = 5; p.missionDone = true;
  const rp = G.advanceMonth(p);
  assert.equal(rp.unitReceived.painted, true);
  assert.ok(rp.unitReceived.name.includes('の専用機'), '専用カラーが新機体へ引き継がれる');
  // 受領しない月（連邦 monthIdx 0→1 は戦車のまま）では載らない
  const f = G.createState({ faction:'fed', seed:9 });
  f.missionDone = true;
  const rf = G.advanceMonth(f);
  assert.equal(rf.ok, true); assert.equal(rf.unitReceived, null);
});

test('UI改善第7弾の配線がある（通知帯・勲章ケース）（UI改善案 項目4・5）', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  // 通知帯の置き場所（結果メッセージの上）と描画
  assert.ok(html.includes('id="notice"'), '通知帯の置き場所がある');
  assert.ok(src.includes('noticeHtml()') && src.includes('notice-band'), '通知帯を描画する');
  assert.ok(src.includes('人事発令') && src.includes('新型機を受領'), '昇進と新型機の通知文がある');
  // 通知の発生源: 日常行動・出撃・後方勤務・戦術SLG決着・月進行
  assert.ok(src.includes('applyPromotionNotice(before)'), '日常行動・出撃・後方勤務で昇進通知を判定する');
  assert.ok(src.includes('applyPromotionNotice(beforeFinish)'), '戦術SLG決着で昇進通知を判定する');
  assert.ok(src.includes('r.unitReceived'), '月進行で新型機受領通知を受け取る');
  assert.ok(src.includes("const r=chooseCareer(state,b.dataset.career); if(r.ok) applyPromotionNotice(before);"), '進路選択でも通知帯を更新する（昇進通知が残存しない）');
  assert.ok(src.includes('unit-received'), '受領直後の機体カードを強調する');
  // 勲章ケース: ステータスへの常時表示と人生記録での表示
  assert.ok(src.includes('medalCaseHtml()') && src.includes('medal-case'), '勲章ケースを表示する');
  assert.ok(src.includes('medal owned'), '人生記録にも勲章アイコン列を出す');
  for (const cls of ['.notice-band{', '.medal-case{', '.medal.owned.gold', '.medal.owned.silver', '.medal.empty{', '.unit-box.unit-received{']) {
    assert.ok(css.includes(cls), cls + ' のスタイルがある');
  }
});

/* ===== Phase 1-B 項目1B-1: 境界値テスト（Issue #6 指定分＋関連境界） ===== */

test('境界値: unitFor 連邦の機体境界（月 4/5、8/9、12/13）', () => {
  assert.equal(G.unitFor('fed', 4, 0, 0).name, '61式戦車（訓練仕様）');
  assert.equal(G.unitFor('fed', 5, 0, 0).name, '戦闘機・支援車両混成');
  assert.equal(G.unitFor('fed', 8, 0, 0).name, '戦闘機・支援車両混成');
  assert.equal(G.unitFor('fed', 9, 0, 0).name, '量産型モビルスーツ（連邦）');
  assert.equal(G.unitFor('fed', 12, 0, 0).name, '量産型モビルスーツ（連邦）');
  assert.notEqual(G.unitFor('fed', 13, 0, 0).name, '量産型モビルスーツ（連邦）');
});

test('境界値: unitFor 連邦終盤機の受領境界（月13で階級 3/4、出撃 9/10）', () => {
  // どちらも満たさない場合は量産型（改）、どちらか一方でも満たせば試作型
  assert.equal(G.unitFor('fed', 13, 3, 9).name, '量産型モビルスーツ（改）');
  assert.equal(G.unitFor('fed', 13, 4, 0).name, '試作型モビルスーツ', '少尉（rankIdx 4）以上で試作型');
  assert.equal(G.unitFor('fed', 13, 0, 10).name, '試作型モビルスーツ', '出撃10回以上でも試作型（救済ルート）');
  assert.equal(G.unitFor('fed', 15, 3, 9).name, '量産型モビルスーツ（改）', '最終月でも同じ境界');
});

test('境界値: unitFor ジオンの機体境界（月 5/6、11/12）', () => {
  assert.equal(G.unitFor('zeon', 5, 0, 0).name, '量産型モビルスーツ');
  assert.equal(G.unitFor('zeon', 6, 0, 0).name, '改良型モビルスーツ');
  assert.equal(G.unitFor('zeon', 11, 0, 0).name, '改良型モビルスーツ');
  assert.equal(G.unitFor('zeon', 12, 0, 0).name, '高機動モビルスーツ');
});

test('境界値: chooseCareer の月境界（9月目は拒否、10月目から選択可）', () => {
  const s = G.createState({ seed:31 });
  s.monthIdx = 9;
  const ng = G.chooseCareer(s, 'special');
  assert.equal(ng.ok, false, 'monthIdx 9 では進路を選べない');
  assert.equal(s.flags.careerPath, undefined, '拒否時は進路が記録されない');
  s.monthIdx = 10;
  const ok = G.chooseCareer(s, 'special');
  assert.equal(ok.ok, true, 'monthIdx 10 から進路を選べる');
  assert.equal(s.flags.careerPath, 'special');
  const info = G.careerInfo(s);
  assert.equal(info.available, true);
});

test('境界値: careerGate の適性ライン境界（適性 9/10）', () => {
  const s = G.createState({ seed:32 });
  // 推薦（信頼50以上）と組織の好感（40以上）の別ルートを切り、適性だけの境界を見る
  assert.ok(s.people.every(p => p.trust < 50)); assert.ok(s.favor < 40);
  s.career.captain = G.CAREER_APTITUDE_LINE - 1;
  const g9 = G.careerGate(s, 'captain');
  assert.equal(g9.mode, 'apprentice'); assert.equal(g9.via, 'none');
  s.career.captain = G.CAREER_APTITUDE_LINE;
  const g10 = G.careerGate(s, 'captain');
  assert.equal(g10.mode, 'full'); assert.equal(g10.via, 'aptitude');
});

test('境界値: 改変度のエンディング分岐（9/10、24/25）', () => {
  const mk = h => { const s = G.createState({ seed:33 }); s.history = h; return s; };
  assert.ok(G.determineEnding(mk(9)).startsWith('無名の兵士'), '改変度9は無名の兵士');
  assert.ok(G.determineEnding(mk(10)).startsWith('歴史の証人'), '改変度10から歴史の証人');
  assert.ok(G.determineEnding(mk(24)).startsWith('歴史の証人'), '改変度24までは歴史の証人');
  assert.ok(G.determineEnding(mk(25)).startsWith('歴史を変えた者'), '改変度25から歴史を変えた者');
});

test('境界値: 改変度ゲートの出撃境界（7/8、奇数の切り捨て）', () => {
  const op8 = G.MAJOR_OPS[3];  // history 8
  const op5 = G.MAJOR_OPS[7];  // history 5（奇数）
  const op12 = G.MAJOR_OPS[15]; // history 12
  assert.equal(G.majorOpHistoryGain(op8, G.HISTORY_GATE_SORTIES - 1), 4, '出撃7回時点の勝利は半減');
  assert.equal(G.majorOpHistoryGain(op8, G.HISTORY_GATE_SORTIES), 8, '出撃8回時点の勝利は全量');
  assert.equal(G.majorOpHistoryGain(op5, 1), 2, '奇数 5 の半減は切り捨てで 2');
  assert.equal(G.majorOpHistoryGain(op5, 8), 5);
  assert.equal(G.majorOpHistoryGain(op12, 7), 6);
  assert.equal(G.majorOpHistoryGain(null, 8), 0, '大作戦でない月は加算なし');
});

test('境界値: advanceMonth は出撃前に進めず、最終月（15）で止まる', () => {
  const s = G.createState({ seed:34 });
  const ng = G.advanceMonth(s);
  assert.equal(ng.ok, false, '任務未完了では月を進められない');
  assert.equal(s.monthIdx, 0, '拒否時は月が進まない');
  s.monthIdx = 14; s.missionDone = true;
  const mid = G.advanceMonth(s);
  assert.equal(mid.ok, true); assert.equal(s.monthIdx, 15); assert.ok(!mid.ended, '15月目に到達しただけでは終戦しない');
  s.missionDone = true;
  const fin = G.advanceMonth(s);
  assert.equal(fin.ok, true); assert.equal(fin.ended, true, '最終月の任務完了で終戦');
  assert.equal(s.monthIdx, G.FINAL_MONTH, 'monthIdx は 15 を超えない');
  assert.equal(s.phase, 'ended');
});

/* 1B-2（2026-12-28）で昇進ラインが 大尉140→150・少佐190→220 へ変わったため、境界を新しいラインへ追随。
   中尉までのライン（100）は不変。 */
test('境界値: 昇進の功績境界（149/150、219/220）と階級上限', () => {
  const s = G.createState({ seed:35 });
  s.merit = 149; G.checkPromotion(s);
  assert.equal(s.rankIdx, 5, '功績149は中尉（大尉ライン 150 の手前）');
  s.merit = 150; G.checkPromotion(s);
  assert.equal(s.rankIdx, 6, '功績150で大尉');
  s.merit = 219; G.checkPromotion(s);
  assert.equal(s.rankIdx, 6, '功績219は大尉（少佐ライン 220 の手前）');
  s.merit = 220; G.checkPromotion(s);
  assert.equal(s.rankIdx, 7, '功績220で少佐');
  assert.ok(s.medals.includes('功績章') && s.medals.includes('殊勲章'), '途中の勲章も授与される');
  const t = G.createState({ seed:36 });
  t.merit = 100000; G.checkPromotion(t);
  assert.equal(t.rankIdx, G.RANK_MERIT.length - 1, '功績が大きくても階級は上限で止まる');
});

test('初期補給の陣営差（1B-4: 連邦70・ジオン55）', () => {
  // 1B-4（2026-12-28）で連邦の初期補給を 80→70 に変更。ジオンは従来どおり55。
  assert.equal(G.createState({ faction:'fed', seed:51 }).supply, 70);
  assert.equal(G.createState({ faction:'zeon', seed:52 }).supply, 55);
});

test('境界値: 専用カラー塗装の解放境界（功績 24/25）', () => {
  const s = G.createState({ seed:37 });
  s.merit = 24; assert.equal(G.paintUnlocked(s), false);
  s.merit = 25; assert.equal(G.paintUnlocked(s), true);
});

/* ===== Phase 1-B 項目1B-3: 「勉強」の適性は進路選択に紐づく ===== */

test('勉強の適性: 未選択時は艦長、進路選択後は選んだ進路に付く（1B-3）', () => {
  const s = G.createState({ seed:41 });
  G.dailyAction(s, 'study');
  assert.equal(s.career.captain, 1, '未選択時の勉強は艦長適性+1（従来どおり）');
  assert.equal(s.career.special, 0);
  const t = G.createState({ seed:42 });
  t.monthIdx = 10;
  assert.equal(G.chooseCareer(t, 'special').ok, true);
  G.dailyAction(t, 'study');
  assert.equal(t.career.special, 1, '特殊部隊を選んだ後の勉強は特殊部隊適性+1');
  assert.equal(t.career.captain, 0, '選んだ進路以外の適性は伸びない');
  const u = G.createState({ seed:43 });
  u.monthIdx = 10;
  assert.equal(G.chooseCareer(u, 'politician').ok, true);
  G.dailyAction(u, 'study');
  assert.equal(u.career.politician, 1, '政治家を選んだ後の勉強は政治家適性+1');
  assert.equal(u.career.captain, 0);
  // 能力値の伸び（知略・指揮）は従来どおり
  const v = G.createState({ seed:44 });
  const witBefore = v.stats.wit;
  G.dailyAction(v, 'study');
  assert.ok(v.stats.wit > witBefore, '勉強で知略は上がる');
});

console.log('All', passed, 'tests passed');
