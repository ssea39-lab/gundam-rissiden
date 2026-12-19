'use strict';
/* 宇宙世紀立志伝 試作版 再現実装
純粋ロジック + ブラウザUI。外部素材なし。セーブ形式 v1 互換。 */

const SAVE_VERSION = 1;
const MONTHS = [
'U.C.0078年10月','U.C.0078年11月','U.C.0078年12月',
'U.C.0079年1月','U.C.0079年2月','U.C.0079年3月','U.C.0079年4月',
'U.C.0079年5月','U.C.0079年6月','U.C.0079年7月','U.C.0079年8月',
'U.C.0079年9月','U.C.0079年10月','U.C.0079年11月','U.C.0079年12月',
'U.C.0080年1月'
];
const FINAL_MONTH = 15;
const TACTICAL_MONTHS = [3, 7, 11, 15];
const MAJOR_OPS = {
3: { name: 'ルウム戦役', history: 8},
7: { name: '地球降下作戦の余波', history: 5},
11: { name: 'オデッサ攻防', history: 7},
15: { name: '最終決戦', history: 12}
};
const RANKS = {
fed: ['二等兵','一等兵','伍長','軍曹','少尉','中尉','大尉','少佐'],
zeon: ['二等兵','一等兵','伍長','軍曹','少尉','中尉','大尉','少佐']
};
const RANK_MERIT = [0, 10, 25, 45, 70, 100, 140, 190];
const ORIGINS = ['地球出身','宇宙コロニー出身','辺境コロニー出身','軍人家庭出身'];
const MOTIVES = ['故郷を守りたい','出世したい','家族の仇を討ちたい','生きる場所がほしい'];
const SPECIALTIES = ['操縦','射撃','格闘','指揮','整備','政治'];
/* 能力値の表示ラベル（内部キーはセーブ形式v1のまま変えず、表示だけ日本語化する） */
const STAT_LABELS = { pilot:'操縦', shoot:'射撃', melee:'格闘', command:'指揮', wit:'知略', politics:'政治', charm:'魅力', mechanic:'整備'};
const COLORS = [
{ name: '蒼', value: '#2b6cb0'}, { name: '紅', value: '#c53030'},
{ name: '翠', value: '#2f855a'}, { name: '紫', value: '#6b46c1'},
{ name: '金', value: '#b7791f'}, { name: '白', value: '#e2e8f0'}
];
const PEOPLE_TEMPLATES = {
fed: [
{ id:'f1', name:'ミナ・セラ', role:'整備班長', desc:'機体の癖を誰より知る整備の鬼。', hue:210, hair:'短い黒髪', lines:['無理な機動は整備泣かせだよ。','生きて帰れば、機体は直せる。']},
{ id:'f2', name:'トーマ・リード', role:'小隊長', desc:'堅実な指揮で部下を帰すことにこだわる。', hue:30, hair:'茶髪', lines:['撤退も任務のうちだ。覚えておけ。','お前の判断を信じている。']},
{ id:'f3', name:'ユキ・ハラ', role:'通信士', desc:'戦場の空気を読むのがうまい通信士。', hue:280, hair:'長い銀髪', lines:['通信が切れたら、まず落ち着いて。','あなたの声、聞こえてるよ。']},
{ id:'f4', name:'カイ・ドラン', role:'ライバル候補', desc:'同年代のエース候補。負けず嫌い。', hue:0, hair:'赤毛', lines:['次は俺が先に落とす。','……悪くない腕だな。']}
],
zeon: [
{ id:'z1', name:'リゼ・ヴァン', role:'整備士官', desc:'補給不足の中でも機体を飛ばし続ける。', hue:120, hair:'緑がかった髪', lines:['部品は有限だ。大事に使え。','その機体、まだ戦える。']},
{ id:'z2', name:'オルグ・ゼイン', role:'中隊長', desc:'派閥の板挟みでも部下を守る指揮官。', hue:45, hair:'金髪', lines:['政治は戦場の外でも戦いだ。','生き残ることが勝利への一歩だ。']},
{ id:'z3', name:'セラ・ミュラー', role:'パイロット仲間', desc:'明るいが戦闘では冷静な僚機。', hue:330, hair:'桃色の髪', lines:['編隊を崩さないでね。','帰ったら一緒に食事しよう。']},
{ id:'z4', name:'ドム・ガルシア', role:'ライバル候補', desc:'派閥の後ろ盾を持つ野心家。', hue:260, hair:'黒髪', lines:['功績は奪い合うものだ。','貴様の名、覚えたぞ。']}
]
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v));}
function monthLabel(idx) { return MONTHS[clamp(idx, 0, FINAL_MONTH)];}
function nextRand(state) {
state.rng = (Math.imul(state.rng >>> 0, 1664525) + 1013904223) >>> 0;
return state.rng / 4294967296;
}
function randInt(state, lo, hi) { return lo + Math.floor(nextRand(state) * (hi - lo + 1));}
function addLog(state, text, kind) {
state.log.push({ date: monthLabel(state.monthIdx), text: String(text), kind: kind || 'info'});
}
function unitFor(faction, monthIdx, rankIdx, sorties) {
if (faction === 'zeon') {
if (monthIdx < 6) return { name:'量産型モビルスーツ', kind:'MS', power:55, armor:50, speed:55, condition:100};
if (monthIdx < 12) return { name:'改良型モビルスーツ', kind:'MS', power:68, armor:60, speed:62, condition:100};
return { name:'高機動モビルスーツ', kind:'MS', power:82, armor:70, speed:80, condition:100};
}
if (monthIdx < 5) return { name:'61式戦車（訓練仕様）', kind:'戦車', power:30, armor:40, speed:30, condition:100};
if (monthIdx < 9) return { name:'戦闘機・支援車両混成', kind:'航空・車両', power:42, armor:38, speed:55, condition:100};
if (monthIdx < 13) return { name:'量産型モビルスーツ（連邦）', kind:'MS', power:74, armor:66, speed:62, condition:100};
/* 終盤は連邦の物量がジオン終盤機（82）を上回る。試作機は少尉以上、または出撃10回以上の救済ルートで受領できる。 */
return (rankIdx >= 4 || (sorties || 0) >= 10)
? { name:'試作型モビルスーツ', kind:'MS', power:100, armor:80, speed:84, condition:100}
: { name:'量産型モビルスーツ（改）', kind:'MS', power:92, armor:74, speed:70, condition:100};
}
/* 機体名のベース名。専用カラー塗装や新型機受領で unit.name には「（○○の専用機）」の
   サフィックスが付くが、機体絵の対応表はベース名で引く（サフィックス付きだと絵が引けず消える不具合の修正）。
   表示名そのものは変えず、照合用に末尾のサフィックスだけを取り除く。 */
function unitBaseName(name) {
return String(name || '').replace(/（[^）]*の専用機）$/, '');
}
function createPeople(faction) {
return PEOPLE_TEMPLATES[faction].map(p => ({
id:p.id, name:p.name, role:p.role, desc:p.desc, trust:10, affection:5, rivalry:5,
alive:true, injured:false, hue:p.hue, hair:p.hair, lines:p.lines.slice()
}));
}
function createState(opts) {
opts = opts || {};
const faction = opts.faction === 'zeon'? 'zeon': 'fed';
const color = COLORS.find(c => c.value === opts.color) || COLORS[0];
const stats = { pilot:20, shoot:20, melee:20, command:15, wit:15, politics:10, charm:15, mechanic:15};
const specMap = { '操縦':'pilot','射撃':'shoot','格闘':'melee','指揮':'command','整備':'mechanic','政治':'politics'};
const specialty = SPECIALTIES.includes(opts.specialty)? opts.specialty: '操縦';
stats[specMap[specialty]] += 15;
const state = {
v: SAVE_VERSION,
name: (opts.name && String(opts.name).trim()) || '名もなき兵士',
faction,
origin: ORIGINS.includes(opts.origin)? opts.origin: ORIGINS[0],
motive: MOTIVES.includes(opts.motive)? opts.motive: MOTIVES[0],
specialty,
color: color.value, colorName: color.name, customPaint: false,
monthIdx: 0, ap: 3, phase: 'daily',
stats,
hp: 100, injury: 0, fatigue: 0, morale: 60, money: 100,
merit: 0, kills: 0, sorties: 0, rankIdx: 0,
unit: unitFor(faction, 0, 0),
assignment: faction === 'zeon'? 'モビルスーツ小隊': '地上部隊',
supply: faction === 'zeon'? 55: 80,
favor: 10, influence: 0, history: 0, warScore: 0,
people: createPeople(faction),
flags: {},
log: [], medals: [], nt: false, ntAwakened: false,
career: { special: 0, captain: 0, politician: 0},
rng: (typeof opts.seed === 'number'? opts.seed: 123456789) >>> 0,
lastResult: null, missionDone: false, loverId: null, endingTitle: null
};
addLog(state, state.name + 'は' + (faction === 'zeon'? 'ジオン軍': '地球連邦軍') + 'に入隊した。', 'life');
return state;
}
function rankName(state) { return RANKS[state.faction][state.rankIdx];}
function checkPromotion(state) {
let promoted = false;
while (state.rankIdx < RANK_MERIT.length - 1 && state.merit >= RANK_MERIT[state.rankIdx + 1]) {
state.rankIdx += 1; promoted = true;
addLog(state, rankName(state) + 'に昇進した。', 'promotion');
if (state.rankIdx === 2) state.medals.push('功績章');
if (state.rankIdx === 4) state.medals.push('殊勲章');
}
return promoted;
}
function paintUnlocked(state) { return state.merit >= 25 || state.rankIdx >= 2;}
function findPerson(state, id) { return state.people.find(p => p.id === id) || null;}

const DAILY_ACTIONS = [
{ id:'training', name:'訓練', desc:'操縦・射撃・格闘を磨く'},
{ id:'study', name:'勉強', desc:'戦術と知識を学ぶ'},
{ id:'social', name:'交流', desc:'仲間と話す（相手を選ぶ）'},
{ id:'romance', name:'恋愛', desc:'気になる相手と過ごす'},
{ id:'maintenance', name:'整備', desc:'機体を整える'},
{ id:'procure', name:'補給調達', desc:'資金30で補給を取り寄せる（ジオンは影響力3も必要）'},
{ id:'faction', name:'派閥工作', desc:'政治と人脈を動かす'},
{ id:'rest', name:'休暇', desc:'疲労と傷を癒やす'},
{ id:'career', name:'進路磨き', desc:'特殊部隊・艦長・政治家の適性を伸ばす'},
{ id:'paint', name:'専用カラー塗装', desc:'パーソナルカラーの機体にする（功績25以上）'}
];
function dailyAction(state, actionId, targetId) {
if (state.phase === 'ended' || state.phase === 'dead') return { ok:false, message:'人生は終わっている。'};
if (state.phase!== 'daily') return { ok:false, message:'今は日常行動の時間ではない。'};
if (state.ap <= 0) return { ok:false, message:'今月の行動回数は残っていない。出撃しよう。'};
const action = DAILY_ACTIONS.find(a => a.id === actionId);
if (!action) return { ok:false, message:'不明な行動。'};
if (actionId === 'paint' &&!paintUnlocked(state)) return { ok:false, message:'まだ専用カラーを許されていない（功績25以上が必要）。'};
if (actionId === 'paint' && state.customPaint) return { ok:false, message:'すでに専用カラー塗装済み。'};
if (actionId === 'procure' && state.supply >= 100) return { ok:false, message:'補給はすでに満タンだ。'};
if (actionId === 'procure' && state.money < 30) return { ok:false, message:'資金が足りない（補給調達には資金30が必要）。'};
if (actionId === 'procure' && state.faction === 'zeon' && state.influence < 3) return { ok:false, message:'調達のツテがない（ジオンの補給調達には影響力3が必要。派閥工作で人脈を作ろう）。'};
state.ap -= 1;
let message = '';
const person = targetId? findPerson(state, targetId): null;
switch (actionId) {
case 'training': {
const gain = randInt(state, 2, 4);
const pilotBefore = state.stats.pilot;
state.stats.pilot = clamp(state.stats.pilot + gain, 0, 100);
state.stats.shoot = clamp(state.stats.shoot + randInt(state, 1, 3), 0, 100);
state.stats.melee = clamp(state.stats.melee + randInt(state, 1, 3), 0, 100);
state.fatigue = clamp(state.fatigue + 12, 0, 100);
/* メッセージの数値は上限クランプ後の実変化量にする（フィードバックの変化チップと食い違わないため） */
message = '訓練で操縦が' + (state.stats.pilot - pilotBefore) + '上がった。';
break;
}
case 'study': {
state.stats.wit = clamp(state.stats.wit + randInt(state, 2, 4), 0, 100);
state.stats.command = clamp(state.stats.command + randInt(state, 1, 3), 0, 100);
state.career.captain += 1;
message = '戦術を学び、判断力が磨かれた。';
break;
}
case 'social': {
const p = person || state.people[randInt(state, 0, state.people.length - 1)];
if (p && p.alive) {
p.trust = clamp(p.trust + randInt(state, 3, 6), 0, 100);
p.affection = clamp(p.affection + randInt(state, 1, 4), 0, 100);
state.stats.charm = clamp(state.stats.charm + 1, 0, 100);
message = p.name + 'と話した。「' + p.lines[randInt(state, 0, p.lines.length - 1)] + '」';
} else message = '話す相手がいなかった。';
break;
}
case 'romance': {
const p = person || state.people.slice().sort((a,b)=>b.affection-a.affection)[0];
if (p && p.alive) {
p.affection = clamp(p.affection + randInt(state, 4, 8), 0, 100);
p.trust = clamp(p.trust + 2, 0, 100);
if (p.affection >= 40 &&!state.loverId) {
state.loverId = p.id; p.romance = true;
addLog(state, p.name + 'と恋人になった。', 'life');
message = p.name + 'と恋人になった。';
} else message = p.name + 'と穏やかな時間を過ごした。';
state.morale = clamp(state.morale + 8, 0, 100);
} else message = '相手がいなかった。';
break;
}
case 'maintenance': {
state.stats.mechanic = clamp(state.stats.mechanic + randInt(state, 1, 3), 0, 100);
const recovery = Math.round(25 * (0.4 + state.supply / 100 * 0.6));
const conditionBefore = state.unit.condition;
state.unit.condition = clamp(state.unit.condition + recovery, 0, 100);
state.supply = clamp(state.supply - 3, 0, 100);
/* メッセージの数値は上限クランプ後の実回復量にする（フィードバックの変化チップと食い違わないため） */
message = '機体の整備が進み、状態が' + (state.unit.condition - conditionBefore) + '回復した。' + (recovery < 25? '（補給不足で回復量が減っている）': '');
break;
}
case 'procure': {
state.money -= 30;
const supplyBefore = state.supply;
if (state.faction === 'zeon') {
state.influence = clamp(state.influence - 3, 0, 100);
state.supply = clamp(state.supply + randInt(state, 7, 11), 0, 100);
message = 'ツテをたどって補給をかき集めた。補給が' + (state.supply - supplyBefore) + '回復した（資金-30・影響力-3）。補給線は細い。';
} else {
state.supply = clamp(state.supply + randInt(state, 12, 18), 0, 100);
message = '補給部隊から物資が届いた。補給が' + (state.supply - supplyBefore) + '回復した（資金-30）。';
}
break;
}
case 'faction': {
state.stats.politics = clamp(state.stats.politics + randInt(state, 2, 4), 0, 100);
state.favor = clamp(state.favor + randInt(state, 2, 5), 0, 100);
state.influence = clamp(state.influence + randInt(state, 1, 4), 0, 100);
state.career.politician += 1;
if (state.faction === 'zeon') state.supply = clamp(state.supply - 2, 0, 100);
message = '派閥との交渉で足場を固めた。';
break;
}
case 'rest': {
state.fatigue = clamp(state.fatigue - 30, 0, 100);
state.injury = clamp(state.injury - 15, 0, 100);
state.hp = clamp(state.hp + 15, 0, 100);
state.morale = clamp(state.morale + 6, 0, 100);
message = '休暇で心身を整えた。';
break;
}
case 'career': {
const focus = targetId === 'captain' || targetId === 'politician'? targetId: 'special';
state.career[focus] += 2;
if (focus === 'special') state.stats.pilot = clamp(state.stats.pilot + 2, 0, 100);
if (focus === 'captain') state.stats.command = clamp(state.stats.command + 2, 0, 100);
if (focus === 'politician') state.stats.politics = clamp(state.stats.politics + 2, 0, 100);
message = ({special:'特殊部隊への適性',captain:'艦長への適性',politician:'政治家への適性'})[focus] + 'を磨いた。';
break;
}
case 'paint': {
state.customPaint = true;
state.unit.name = state.unit.name + '（' + state.colorName + 'の専用機）';
state.morale = clamp(state.morale + 10, 0, 100);
addLog(state, '機体をパーソナルカラー（' + state.colorName + '）に塗装した。', 'life');
message = '専用カラーの機体を受領した。';
break;
}
}
addLog(state, action.name + '：' + message, 'daily');
return { ok:true, message};
}
function warReport(state) {
const op = MAJOR_OPS[state.monthIdx];
const base = state.faction === 'zeon'
? (state.monthIdx < 6? 'ジオン軍はMSの優位で攻勢を続けているが、補給線は細い。': '連邦の物量が押し返し始め、戦線は苦しくなっている。')
: (state.monthIdx < 6? '連邦軍はMSを持たず苦戦している。耐えることが任務だ。': '連邦の新型機が配備され、反攻の兆しが見える。');
return (op? '' + op.name + 'が迫っている。': '') + base + ' 補給:' + state.supply + ' 戦況:' + state.warScore;
}
function missionBriefing(state) {
/* 出撃前ブリーフィング（表示専用・純粋関数）。内容は既存データだけから生成し、無い情報は作らない。
   - 任務種別: TACTICAL_MONTHS の月は大作戦（戦術SLG）、それ以外は通常任務（局面戦闘）
   - 必須/任意: advanceMonth は missionDone でないと翌月へ進めない仕様のため、出撃は常に「必須」
   - 歴史改変: 大作戦は MAJOR_OPS の history 値（勝利時の加算）だけを表示する */
const op = MAJOR_OPS[state.monthIdx] || null;
const tactical = TACTICAL_MONTHS.includes(state.monthIdx);
return {
kind: tactical? 'tactical': 'encounter',
opName: op? op.name: null,
title: tactical? (op? '大作戦「' + op.name + '」': '大作戦'): '通常任務',
dateLabel: monthLabel(state.monthIdx),
situation: warReport(state),
required: true,
requiredText: state.monthIdx >= FINAL_MONTH? '必須の出撃（終えないと終戦を迎えられない）': '必須の出撃（終えないと翌月へ進めない）',
historyBonus: op? op.history: 0,
unitName: state.unit.name,
unitCondition: state.unit.condition,
supply: state.supply
};
}
function missionDebrief(state) {
/* 出撃後デブリーフィング（表示専用・純粋関数）。state.lastResult と現在の state だけから生成し、
   無い情報は作らない。古いセーブの lastResult には historyGain / newMedals が無いため 0 / [] で受ける。
   - 資金収入は applyCombatResult の仕様（功績×2）どおり
   - 昇進は result.promoted、勲章は result.newMedals（checkPromotion が今回追加した分だけ）を使う */
const r = state.lastResult;
if (!r) return null;
const op = MAJOR_OPS[state.monthIdx] || null;
const dead = state.phase === 'dead';
const outcome = dead? 'dead': (r.outcome || (r.victory? 'victory': 'defeat'));
return {
outcome,
outcomeLabel: dead? '戦死': (outcome === 'victory'? '勝利': (outcome === 'retreat'? '撤退': '敗北')),
title: (op? '大作戦「' + op.name + '」': '通常任務') + ' デブリーフィング',
dateLabel: monthLabel(state.monthIdx),
summary: r.summary || '',
kills: r.kills || 0,
merit: r.merit || 0,
moneyGain: (r.merit || 0) * 2,
damage: r.damage || 0,
unitDamage: r.unitDamage || 0,
historyGain: r.historyGain || 0,
history: state.history,
promoted: !!r.promoted,
rank: rankName(state),
newMedals: Array.isArray(r.newMedals)? r.newMedals.slice(): [],
dead,
finalMonth: state.monthIdx >= FINAL_MONTH
};
}
function combatPower(state) {
const s = state.stats;
const conditionFactor = 0.5 + state.unit.condition / 200;
const supplyFactor = 0.75 + state.supply / 200;
const moraleBonus = (state.morale - 50) * 0.06;
const fatiguePenalty = state.fatigue * 0.15;
const injuryPenalty = state.injury * 0.12;
const paintBonus = state.customPaint? 5: 0;
const ntBonus = state.ntAwakened? 4: 0;
const base = s.pilot * 0.4 + s.shoot * 0.3 + s.melee * 0.2 + s.command * 0.1 + state.unit.power * 0.5;
return base * conditionFactor * supplyFactor + paintBonus + moraleBonus + ntBonus - fatiguePenalty - injuryPenalty;
}
function applyCombatResult(state, result) {
state.sorties += 1;
state.merit += result.merit;
state.kills += result.kills;
state.hp = clamp(state.hp - result.damage, 0, 100);
state.unit.condition = clamp(state.unit.condition - result.unitDamage, 0, 100);
state.fatigue = clamp(state.fatigue + 15, 0, 100);
state.money += result.merit * 2;
state.warScore = clamp(state.warScore + (result.victory? 4: -3), -100, 100);
const op = MAJOR_OPS[state.monthIdx];
/* デブリーフィング表示用の内訳（表示専用。戦闘ルールは変えない）。増加量はクランプ後の実差分で確定させる */
const historyBefore = state.history;
result.historyGain = 0;
if (op && result.victory) {
state.history = clamp(state.history + op.history, 0, 100);
addLog(state, op.name + 'で戦果を挙げ、歴史の流れがわずかに変わった（改変度+' + op.history + '）。', 'history');
}
if (result.damage >= 25) state.injury = clamp(state.injury + 20, 0, 100);
state.missionDone = true;
state.lastResult = result;
state.phase = 'result';
const medalsBefore = state.medals.length;
const promoted = checkPromotion(state);
result.promoted = promoted;
result.newMedals = state.medals.slice(medalsBefore);
result.historyGain = state.history - historyBefore;
addLog(state, result.summary, 'combat');
if (state.hp <= 0) {
state.phase = 'dead';
state.endingTitle = '戦死';
addLog(state, state.name + 'は戦場で命を落とした。', 'life');
}
return result;
}
function fmtBonus(v) { const r = Math.round(v * 100) / 100; return (r > 0? '+': '') + String(r); }
function encounterChoices(state) {
/* 出撃方針の選択肢と説明（表示専用・純粋関数）。数値は resolveEncounter の実装そのものから生成し、
   説明と実際の計算が食い違わないようにする。
   - front: ボーナスなし、リスク増減なし
   - flank: ボーナス = 知略×0.2、リスク+5（被ダメージが増える）
   - support: ボーナス = 指揮×0.25、リスク-5（被ダメージが減る）
   - retreat: 必ず撤退扱い（勝利なし）、功績2、被害は最大12に抑えられる
   勝利時は功績8＋撃破数×3、敗北時は功績3（resolveEncounter の仕様）。 */
const flankBonus = state.stats.wit * 0.2;
const supportBonus = state.stats.command * 0.25;
return [
{ id:'front', name:'正面から交戦', bonus:0, desc:'追加ボーナスなし。戦闘力そのままで敵と勝負する。勝利で功績8＋撃破数×3、敗北でも功績3。'},
{ id:'flank', name:'側面から奇襲', bonus:flankBonus, desc:'知略×0.2＝'+fmtBonus(flankBonus)+'のボーナスで勝ちやすくなる（スコアが上がる分、被害も減る）。その分深く踏み込むため、同じスコア同士で比べると被害は+5相当増える。'},
{ id:'support', name:'味方を援護', bonus:supportBonus, desc:'指揮×0.25＝'+fmtBonus(supportBonus)+'のボーナス。味方と連携して戦うため、同じスコア同士で比べると被害は-5相当減る（スコア上昇でも被害は減る）。'},
{ id:'retreat', name:'撤退を判断', bonus:-10, desc:'勝利にはならない代わりに、被害を最大12に抑えて戦線を離れる。功績は2だけ入る。'}
];
}
function resolveEncounter(state, choiceId) {
if (state.phase === 'ended' || state.phase === 'dead') return { ok:false, message:'人生は終わっている。'};
if (state.missionDone) return { ok:false, message:'今月の出撃は完了している。'};
const power = combatPower(state);
const enemy = 45 + state.monthIdx * 2 + randInt(state, -8, 8);
let bonus = 0, risk = 0, label = '正面から交戦';
if (choiceId === 'flank') { bonus = state.stats.wit * 0.2; risk = 5; label = '側面から奇襲';}
if (choiceId === 'support') { bonus = state.stats.command * 0.25; risk = -5; label = '味方を援護';}
if (choiceId === 'retreat') { bonus = -10; risk = -20; label = '撤退を判断';}
const roll = nextRand(state) * 20 - 10;
const score = power + bonus + roll - enemy;
const victory = choiceId === 'retreat'? false: score >= 0;
const kills = victory? randInt(state, 1, 3): (score > -15? randInt(state, 0, 1): 0);
const merit = choiceId === 'retreat'? 2: (victory? 8 + kills * 3: 3);
let damage = clamp(Math.round(20 - score * 0.4 + risk + randInt(state, -5, 8)), 0, 60);
if (choiceId === 'retreat') damage = clamp(damage, 0, 12);
const result = {
victory, outcome: choiceId === 'retreat'? 'retreat': (victory? 'victory': 'defeat'), kills, merit, damage, unitDamage: clamp(damage + randInt(state, 0, 10), 0, 70),
summary: label + '。' + (victory? '敵を退け、撃破' + kills + '。': (choiceId === 'retreat'? '被害を抑えて撤退した。': '苦戦し、戦線を離れた。')) + ' 被害' + damage + '。'
};
applyCombatResult(state, result);
return { ok:true, result};
}
/* 戦術SLG */
function battleRand(battle) {
battle.rng = (Math.imul(battle.rng >>> 0, 1664525) + 1013904223) >>> 0;
return battle.rng / 4294967296;
}
function createTactical(state) {
const W = 8, H = 6;
const power = combatPower(state);
const playerHp = Math.round(45 + power * 0.55);
const playerAtk = Math.round(10 + power * 0.22);
const playerMove = state.unit.speed >= 60? 3: 2;
const allyHp = Math.round(30 + state.unit.power * 0.45);
const allyAtk = Math.round(8 + state.unit.power * 0.18);
const m = state.monthIdx;
let enemyHp = Math.round((28 + m * 1.2) * 1.1); /* 敵強度バリアントE6: E4（HP1.1倍・攻撃+1）を土台に、連邦プレイ時の相手だけ月次で増える追加強化 */
let enemyAtk = Math.round(8 + m * 0.5) + 1;
/* E6追加分: 連邦の相手は後半ほど強い精鋭という想定で、HP倍率は月次比例（m3:×1.06→m15:×1.30）、攻撃は月7で+1・月11以降+2 */
if (state.faction === 'fed') { enemyHp = Math.round(enemyHp * (1 + 0.02 * m)); enemyAtk += (m >= 11 ? 2 : (m >= 7 ? 1 : 0)); }
const units = [
{ id:'player', side:'ally', x:1, y:3, hp:playerHp, maxHp:playerHp, atk:playerAtk, move:playerMove, range:2, name:state.name, moved:false, acted:false},
{ id:'ally1', side:'ally', x:0, y:2, hp:allyHp, maxHp:allyHp, atk:allyAtk, move:2, range:2, name:'僚機', moved:false, acted:false},
{ id:'e1', side:'enemy', x:6, y:2, hp:enemyHp, maxHp:enemyHp, atk:enemyAtk, move:2, range:2, name:'敵機A', moved:false, acted:false},
{ id:'e2', side:'enemy', x:7, y:3, hp:enemyHp, maxHp:enemyHp, atk:enemyAtk, move:2, range:2, name:'敵機B', moved:false, acted:false},
{ id:'e3', side:'enemy', x:6, y:4, hp:Math.max(20, enemyHp - 5), maxHp:Math.max(20, enemyHp - 5), atk:Math.max(6, enemyAtk - 1), move:2, range:1, name:'敵機C', moved:false, acted:false}
];
/* 戦場種別は作戦名からの表示分類（ルウム戦役・最終決戦=宇宙、地球降下作戦の余波・オデッサ攻防=地表）。
   盤面の背景表示専用で、戦闘ルールには使わない。 */
const field = (m === 7 || m === 11)? 'ground': 'space';
return { w:W, h:H, units, turn:1, selected:'player', finished:false, victory:false, outcome:null, field, rng: state.rng >>> 0, log:['戦術SLG開始。']};
}
function dist(a,b){ return Math.abs(a.x-b.x)+Math.abs(a.y-b.y);}
function cellFree(battle, x, y) {
return x >= 0 && y >= 0 && x < battle.w && y < battle.h && !battle.units.some(v => v.hp > 0 && v.x === x && v.y === y);
}
function stepToward(battle, u, target) {
const dirs = [[1,0],[-1,0],[0,1],[0,-1]].sort((a,b) => (Math.abs(u.x+a[0]-target.x)+Math.abs(u.y+a[1]-target.y)) - (Math.abs(u.x+b[0]-target.x)+Math.abs(u.y+b[1]-target.y)));
for (const d of dirs) {
const nx = u.x + d[0], ny = u.y + d[1];
if (cellFree(battle, nx, ny) && Math.abs(nx-target.x)+Math.abs(ny-target.y) < dist(u,target)) { u.x = nx; u.y = ny; return true; }
}
return false;
}
function moveToward(battle, u, target) {
let steps = 0;
while (steps < u.move && dist(u,target) > u.range) { if (!stepToward(battle, u, target)) break; steps++; }
return steps > 0;
}
function tacticalMove(battle, unitId, x, y) {
const u = battle.units.find(v=>v.id===unitId);
if (!u || u.hp<=0 || battle.finished) return {ok:false,message:'移動できない。'};
if (u.side !== 'ally') return {ok:false,message:'敵は手動で動かせない。'};
if (u.moved) return {ok:false,message:'このターンは移動済み。'};
if (x<0||y<0||x>=battle.w||y>=battle.h) return {ok:false,message:'盤外。'};
if (battle.units.some(v=>v.hp>0 && v.x===x && v.y===y)) return {ok:false,message:'占有されている。'};
if (dist(u,{x,y})>u.move) return {ok:false,message:'移動範囲外。'};
u.x=x; u.y=y; u.moved=true; battle.log.push(u.name+'が移動した。');
return {ok:true};
}
function dealDamage(battle, a, t) {
const variance = 0.85 + battleRand(battle) * 0.3;
const dmg = Math.max(1, Math.round(a.atk * variance));
t.hp -= dmg;
battle.log.push(a.name+'の攻撃。'+t.name+'に'+dmg+'（HP'+Math.max(0,t.hp)+'）');
return dmg;
}
function tacticalAttack(battle, attackerId, targetId) {
const a=battle.units.find(v=>v.id===attackerId), t=battle.units.find(v=>v.id===targetId);
if(!a||!t||a.hp<=0||t.hp<=0||battle.finished) return {ok:false,message:'攻撃できない。'};
if(a.side!=='ally') return {ok:false,message:'敵は手動で攻撃させられない。'};
if(a.acted) return {ok:false,message:'このターンは攻撃済み。'};
if(dist(a,t)>a.range) return {ok:false,message:'射程外。'};
a.acted=true;
dealDamage(battle,a,t);
checkTacticalEnd(battle);
return {ok:true};
}
function tacticalRangeInfo(battle, unitId) {
/* 戦術SLGの範囲表示用（純粋関数・戦闘ルールは変更しない）。
   移動可能マスは tacticalMove と同じ判定（マンハッタン距離 <= move、かつ占有されていない空きマス）、
   攻撃範囲・攻撃可能対象は tacticalAttack と同じ判定（マンハッタン距離 <= range）で算出する。 */
const u = battle.units.find(v=>v.id===unitId);
if (!u || u.hp<=0 || battle.finished || u.side!=='ally') return { unit:null, moveCells:[], attackCells:[], targets:[] };
const moveCells=[], attackCells=[], targets=[];
for (let y=0;y<battle.h;y++) for (let x=0;x<battle.w;x++) {
const d = Math.abs(x-u.x)+Math.abs(y-u.y);
if (d>0 && d<=u.move && cellFree(battle,x,y)) moveCells.push({x,y});
if (d>0 && d<=u.range) attackCells.push({x,y});
}
for (const t of battle.units) if (t.side!==u.side && t.hp>0 && dist(u,t)<=u.range) targets.push(t.id);
return { unit:u, moveCells, attackCells, targets };
}
function checkTacticalEnd(battle){
const enemies=battle.units.filter(u=>u.side==='enemy'&&u.hp>0);
const player=battle.units.find(u=>u.id==='player');
if(player&&player.hp<=0){battle.finished=true;battle.victory=false;battle.outcome='defeat';}
else if(enemies.length===0){battle.finished=true;battle.victory=true;battle.outcome='victory';}
}
function allAlliesActed(battle) {
return battle.units.filter(u=>u.side==='ally'&&u.hp>0).every(u=>u.acted);
}
function tacticalEndTurn(battle) {
if (battle.finished) return {ok:false,message:'戦闘は終わっている。'};
/* 敵ターン */
for (const e of battle.units.filter(u=>u.side==='enemy'&&u.hp>0)) {
if (battle.finished) break;
const foes=battle.units.filter(u=>u.side==='ally'&&u.hp>0).sort((a,b)=>dist(e,a)-dist(e,b));
if (!foes.length) break;
const target=foes[0];
moveToward(battle,e,target);
if (dist(e,target)<=e.range && target.hp>0) dealDamage(battle,e,target);
checkTacticalEnd(battle);
}
battle.turn++;
for (const u of battle.units) { u.moved=false; u.acted=false; }
battle.log.push('ターン'+battle.turn+'開始。');
return {ok:true};
}
function autoMoveBestCell(battle, u, target) {
/* オート戦闘の移動規則（仕様）: 手動操作の移動規則と同一にする。
   移動範囲内（md>0 かつ md<=u.move）の空きマスの中から、標的までの距離（nd）が
   現在より小さくなるマスを選び、その中で nd が最小のマスへ直接移動する。
   同点（nd が等しいマスが複数）の場合はタイブレークとして走査順
   （x 昇順→y 昇順）で最初に見つかったマスを採用する。この走査順は仕様として
   固定し、回帰テスト（tests/logic.test.mjs）で挙動を固定する。
   設計意図: 旧来の直進移動（stepToward）は自機を敵全員の射程が重なる位置まで
   運び、オートだけが理不尽に集中砲火を受けるため、手動と同じ規則へ統一した。 */
const d = dist(u, target);
let best = null, bestD = d;
for (let x = 0; x < battle.w; x++) for (let y = 0; y < battle.h; y++) {
const nd = Math.abs(x - target.x) + Math.abs(y - target.y);
const md = Math.abs(x - u.x) + Math.abs(y - u.y);
if (md > 0 && md <= u.move && nd < bestD && cellFree(battle, x, y)) { best = { x, y }; bestD = nd; }
}
if (best) { u.x = best.x; u.y = best.y; return true; }
return false;
}
function tacticalAuto(state, battle) {
let guard=0;
while(!battle.finished && guard<30){
guard++;
for(const u of battle.units.filter(v=>v.side==='ally'&&v.hp>0)){
if(battle.finished) break;
const foes=battle.units.filter(v=>v.side==='enemy'&&v.hp>0).sort((a,b)=>dist(u,a)-dist(u,b));
if(!foes.length) break;
const target=foes[0];
if(dist(u,target)>u.range){ autoMoveBestCell(battle,u,target); u.moved=true; }
if(dist(u,target)<=u.range && target.hp>0){ u.acted=true; dealDamage(battle,u,target); checkTacticalEnd(battle); }
}
if(!battle.finished) tacticalEndTurn(battle);
}
if(!battle.finished){ battle.finished=true; battle.victory=false; battle.outcome='retreat'; }
return finishTactical(state,battle);
}
function finishTactical(state,battle,opts){
if(state.missionDone) return {ok:false,message:'出撃済み。'};
checkTacticalEnd(battle);
const enemyDown=battle.units.filter(u=>u.side==='enemy'&&u.hp<=0).length;
const player=battle.units.find(u=>u.id==='player');
let outcome = battle.outcome;
if (!outcome) outcome = 'retreat';
const hpFrac = player? clamp(Math.max(0,player.hp) / (player.maxHp || 60), 0, 1): 0;
let damage = Math.round((1 - hpFrac) * 55);
let merit;
if (outcome === 'victory') { damage = clamp(damage, 0, 35); merit = 12 + enemyDown * 3; }
else if (outcome === 'defeat') { damage = clamp(Math.max(damage, 35), 0, 50); merit = 4; }
else { damage = clamp(damage, 0, 15); merit = 2 + enemyDown; }
state.rng = battle.rng >>> 0;
const result={ victory: outcome === 'victory', outcome, kills:enemyDown, merit, damage, unitDamage: clamp(damage + 5, 0, 70),
summary:(MAJOR_OPS[state.monthIdx]?MAJOR_OPS[state.monthIdx].name:'大作戦')+'を戦術SLGで戦った。'+(outcome==='victory'?'勝利。':(outcome==='defeat'?'敗北。':'撤退した。'))+'撃破'+enemyDown+'。被害'+damage+'。'};
applyCombatResult(state,result);
return {ok:true,result};
}
function careerInfo(state) {
/* 進路選択の表示情報（表示専用・純粋関数）。内容は chooseCareer / determineEnding / 日常行動の実装に基づく。
   現行仕様の事実:
   - 進路は monthIdx>=10（終盤）から選べる。適性・階級・実績などの追加条件はなく、進路磨きは必須ではない（polishNeeded は全進路 false）。
   - 選ぶと配属名が変わり、エンディングの基礎名がその進路で確定する（determineEnding は flags.careerPath を優先）。
   - 選択は一度きり（UI では選択後に選択肢が出ない）。これが実質のデメリット。
   - 選ばずに終戦すると、最も高い適性の進路がエンディングに反映される（determineEnding のフォールバック）。
   - 適性は「進路磨き」で+2（関連能力も+2）。艦長適性は「勉強」でも+1、政治家適性は「派閥工作」でも+1。 */
const defs = [
{ id:'special', name:'特殊部隊', assignment:'特殊部隊', ending:'特殊部隊のエース', statKey:'pilot',
  polish:'進路磨き（特殊部隊）1回で適性+2・操縦+2。磨きは任意で、しなくても進路は選べる'},
{ id:'captain', name:'艦長', assignment:'艦長候補', ending:'艦長への道', statKey:'command',
  polish:'進路磨き（艦長）1回で適性+2・指揮+2。「勉強」でも艦長適性+1（知略・指揮も上がる）。磨きは任意'},
{ id:'politician', name:'政治家', assignment:'政治工作班', ending:'政界への一歩', statKey:'politics',
  polish:'進路磨き（政治家）1回で適性+2・政治+2。「派閥工作」でも政治家適性+1（政治・好感・影響力も上がる。ジオンは補給-2）。磨きは任意'}
];
return {
available: state.monthIdx >= 10,
chosen: state.flags.careerPath || null,
note:'進路は終盤（'+monthLabel(10)+'以降）に一度だけ選べる。適性・階級などの追加条件はなく、進路磨きは必須ではない。選ばずに終戦すると、最も高い適性の進路がエンディングに反映される。',
paths: defs.map(d => ({
id: d.id, name: d.name, assignment: d.assignment, ending: d.ending,
aptitude: state.career[d.id] || 0,
statLabel: STAT_LABELS[d.statKey], statValue: state.stats[d.statKey],
requirement: '終盤（'+monthLabel(10)+'以降）に選択可能。適性・階級などの追加条件なし',
merit: '配属が「' + d.assignment + '」になり、エンディングが「' + d.ending + '」方向で確定する',
demerit: '一度選ぶと他の進路へは変更できない',
polish: d.polish,
polishNeeded: false
}))
};
}
function chooseCareer(state, path) {
if (!['special','captain','politician'].includes(path)) return {ok:false,message:'不明な進路。'};
if (state.phase === 'dead' || state.phase === 'ended') return {ok:false,message:'人生は終わっている。'};
if (state.monthIdx < 10) return {ok:false,message:'進路分岐は終盤（10月目以降）に選ぶ。'};
state.flags.careerPath = path;
state.assignment = ({special:'特殊部隊',captain:'艦長候補',politician:'政治工作班'})[path];
addLog(state, '進路を「'+state.assignment+'」に定めた。', 'life');
return {ok:true,message:state.assignment+'への道を選んだ。'};
}
function determineEnding(state) {
if (state.phase === 'dead') return '戦死';
const path = state.flags.careerPath || Object.keys(state.career).sort((a,b)=>state.career[b]-state.career[a])[0];
const base = ({special:'特殊部隊のエース',captain:'艦長への道',politician:'政界への一歩'})[path];
const historyNote = state.history >= 25? '歴史を変えた者': (state.history >= 10? '歴史の証人': '無名の兵士');
const loverNote = state.loverId? '、愛する人と共に': '';
return historyNote + '：' + base + loverNote;
}
function makeRecord(state) {
return {
id: 'rec-' + state.name + '-' + state.monthIdx + '-' + state.sorties + '-' + (state.rng >>> 0),
name: state.name, faction: state.faction,
endingTitle: state.endingTitle || determineEnding(state),
date: monthLabel(state.monthIdx),
rank: rankName(state), merit: state.merit, kills: state.kills, sorties: state.sorties,
history: state.history, medals: state.medals.slice(),
timeline: state.log.map(l=>({date:l.date,text:l.text,kind:l.kind}))
};
}
function advanceMonth(state) {
if (state.phase === 'dead') return {ok:false,message:'戦死したため人生は終了している。', record:makeRecord(state)};
if (state.phase === 'ended') return {ok:false,message:'終戦済み。', record:makeRecord(state)};
if (!state.missionDone) return {ok:false,message:'今月の出撃を終えてから月を進めよう。'};
if (state.monthIdx >= FINAL_MONTH) {
state.phase='ended'; state.endingTitle=determineEnding(state);
addLog(state,'終戦を迎えた。'+state.endingTitle,'life');
return {ok:true,ended:true,message:'終戦エピローグ',record:makeRecord(state)};
}
state.monthIdx+=1; state.ap=3; state.phase='daily'; state.missionDone=false; state.lastResult=null;
state.supply=clamp(state.supply + (state.faction==='zeon'? randInt(state,-6,-2): randInt(state,0,6)),0,100);
state.money+=20+state.rankIdx*10;
state.fatigue=clamp(state.fatigue-10,0,100);
const newUnit=unitFor(state.faction,state.monthIdx,state.rankIdx,state.sorties);
if(newUnit.power>state.unit.power){
state.unit=newUnit;
if(state.customPaint) state.unit.name+='（'+state.colorName+'の専用機）';
addLog(state,'新型機「'+state.unit.name+'」を受領した。','life');
}
if(state.monthIdx===12 &&!state.ntAwakened && nextRand(state)<0.3){ state.nt=true; state.ntAwakened=true; addLog(state,'不思議な感覚が芽生えた（NT覚醒）。','life');}
addLog(state, monthLabel(state.monthIdx)+'になった。'+warReport(state),'war');
return {ok:true,message:monthLabel(state.monthIdx)};
}
function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v);}
function isIntIn(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi;}
function validateSave(obj) {
const errors=[];
if(!obj||typeof obj!=='object'||Array.isArray(obj)) return ['オブジェクトでない'];
if(obj.v!==1) errors.push('vが1でない');
const required=['name','faction','origin','motive','specialty','color','colorName','customPaint','monthIdx','ap','phase','stats','hp','injury','fatigue','morale','money','merit','kills','sorties','rankIdx','unit','assignment','supply','favor','influence','history','warScore','people','flags','log','medals','nt','ntAwakened','career','rng','lastResult','missionDone','loverId','endingTitle'];
for(const k of required) if(!(k in obj)) errors.push(k+'が欠けている');
for(const k of ['name','origin','motive','specialty','color','colorName','assignment','phase']) if(k in obj && typeof obj[k]!=='string') errors.push(k+'が文字列でない');
if(typeof obj.name==='string' && !obj.name.trim()) errors.push('nameが空');
if(obj.faction!=='fed'&&obj.faction!=='zeon') errors.push('factionが不正');
if(!isIntIn(obj.monthIdx,0,15)) errors.push('monthIdxが不正（0〜15の整数）');
if(!isIntIn(obj.ap,0,3)) errors.push('apが不正');
if(!isIntIn(obj.rankIdx,0,7)) errors.push('rankIdxが不正');
for(const k of ['hp','injury','fatigue','morale','supply','favor','influence','history']) if(!isFiniteNum(obj[k])||obj[k]<0||obj[k]>100) errors.push(k+'が不正');
if(!isFiniteNum(obj.warScore)||obj.warScore<-100||obj.warScore>100) errors.push('warScoreが不正');
if(!isFiniteNum(obj.money)||obj.money<0) errors.push('moneyが不正');
for(const k of ['merit','kills','sorties']) if(!isIntIn(obj[k],0,100000)) errors.push(k+'が不正');
if(!isIntIn(obj.rng,0,4294967295)) errors.push('rngが不正');
for(const k of ['customPaint','missionDone','ntAwakened']) if(typeof obj[k]!=='boolean') errors.push(k+'が真偽値でない');
if(typeof obj.nt!=='boolean'&&!isFiniteNum(obj.nt)) errors.push('ntが不正');
if(obj.loverId!==null&&typeof obj.loverId!=='string') errors.push('loverIdが不正');
if(obj.endingTitle!==null&&typeof obj.endingTitle!=='string') errors.push('endingTitleが不正');
if(obj.lastResult!==null&&typeof obj.lastResult!=='object') errors.push('lastResultが不正');
if(!obj.flags||typeof obj.flags!=='object'||Array.isArray(obj.flags)) errors.push('flagsが不正');
if(!Array.isArray(obj.medals)||obj.medals.some(m=>typeof m!=='string')) errors.push('medalsが不正');
if(!obj.stats||typeof obj.stats!=='object') errors.push('statsが不正');
else for(const k of ['pilot','shoot','melee','command','wit','politics','charm','mechanic']) if(!isFiniteNum(obj.stats[k])||obj.stats[k]<0||obj.stats[k]>100) errors.push('stats.'+k+'が不正');
if(!obj.unit||typeof obj.unit!=='object') errors.push('unitが不正');
else {
for(const k of ['name','kind']) if(typeof obj.unit[k]!=='string') errors.push('unit.'+k+'が不正');
for(const k of ['power','armor','speed']) if(!isFiniteNum(obj.unit[k])||obj.unit[k]<0) errors.push('unit.'+k+'が不正');
if(!isFiniteNum(obj.unit.condition)||obj.unit.condition<0||obj.unit.condition>100) errors.push('unit.conditionが不正');
}
if(!obj.career||typeof obj.career!=='object') errors.push('careerが不正');
else for(const k of ['special','captain','politician']) if(!isFiniteNum(obj.career[k])||obj.career[k]<0) errors.push('career.'+k+'が不正');
if(!Array.isArray(obj.people)) errors.push('peopleが配列でない');
else obj.people.forEach((p,i)=>{
if(!p||typeof p!=='object'){ errors.push('people['+i+']が不正'); return; }
for(const k of ['id','name']) if(typeof p[k]!=='string'||!p[k]) errors.push('people['+i+'].'+k+'が不正');
for(const k of ['trust','affection','rivalry']) if(!isFiniteNum(p[k])||p[k]<0||p[k]>100) errors.push('people['+i+'].'+k+'が不正');
if(typeof p.alive!=='boolean') errors.push('people['+i+'].aliveが不正');
if(!Array.isArray(p.lines)||p.lines.length===0||p.lines.some(l=>typeof l!=='string')) errors.push('people['+i+'].linesが不正');
});
if(!Array.isArray(obj.log)) errors.push('logが配列でない');
else obj.log.forEach((l,i)=>{
if(!l||typeof l!=='object'||typeof l.date!=='string'||typeof l.text!=='string') errors.push('log['+i+']が不正');
});
return errors;
}
function normalizeRecords(raw) {
let arr = raw;
if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch (e) { return []; } }
if (!Array.isArray(arr)) return [];
return arr.filter(r => r && typeof r === 'object').map(r => ({
id: typeof r.id === 'string'? r.id: 'rec-unknown',
name: typeof r.name === 'string'? r.name: '不明',
faction: r.faction === 'zeon'? 'zeon': 'fed',
endingTitle: typeof r.endingTitle === 'string'? r.endingTitle: '',
date: typeof r.date === 'string'? r.date: '',
rank: typeof r.rank === 'string'? r.rank: '',
merit: isFiniteNum(r.merit)? r.merit: 0,
kills: isFiniteNum(r.kills)? r.kills: 0,
sorties: isFiniteNum(r.sorties)? r.sorties: 0,
history: isFiniteNum(r.history)? r.history: 0,
medals: Array.isArray(r.medals)? r.medals.filter(m=>typeof m==='string'): [],
timeline: Array.isArray(r.timeline)? r.timeline.filter(t=>t&&typeof t==='object'&&typeof t.date==='string'&&typeof t.text==='string'): []
}));
}
function serializeState(state){ return JSON.stringify(state);}
/* セーブ保護ガード判定（純粋関数）。
saves は listSaves() 形式の配列（{slot, empty, ...}）を想定する。
- 'new-game': slot 0（オートセーブ）に既存セーブがあると、新規入隊で上書きされるため確認が必要
- 'delete': slot 0 の削除は、既存セーブがある場合に確認が必要（手動スロットの削除は確認不要）
- 'overwrite': 対象スロットに既存セーブがある場合に確認が必要（空きスロットは不要）
破損セーブ（error）も占有として扱い、上書き・削除の前に確認する。 */
function saveSlotOccupied(saves, slot) {
if (!Array.isArray(saves)) return false;
const entry = saves.find(s => s && s.slot === slot);
return !!(entry && !entry.empty);
}
function needsSaveConfirm(saves, action, slot) {
if (action === 'new-game') return saveSlotOccupied(saves, 0);
if (action === 'delete') return slot === 0 && saveSlotOccupied(saves, 0);
if (action === 'overwrite') return saveSlotOccupied(saves, slot);
return false;
}
function parseState(json){
let obj;
try { obj=typeof json==='string'?JSON.parse(json):json; } catch(e) { throw new Error('セーブ形式エラー: JSONとして読めない'); }
const errors=validateSave(obj);
if(errors.length) throw new Error('セーブ形式エラー: '+errors.join(', '));
return obj;
}
const GameLogic={SAVE_VERSION,MONTHS,FINAL_MONTH,TACTICAL_MONTHS,MAJOR_OPS,RANKS,RANK_MERIT,ORIGINS,MOTIVES,SPECIALTIES,STAT_LABELS,COLORS,DAILY_ACTIONS,createState,monthLabel,rankName,checkPromotion,paintUnlocked,dailyAction,warReport,missionBriefing,missionDebrief,combatPower,encounterChoices,resolveEncounter,createTactical,tacticalMove,tacticalAttack,tacticalRangeInfo,tacticalAuto,tacticalEndTurn,allAlliesActed,finishTactical,unitFor,unitBaseName,normalizeRecords,careerInfo,chooseCareer,determineEnding,makeRecord,advanceMonth,validateSave,serializeState,parseState,saveSlotOccupied,needsSaveConfirm,nextRand};
if(typeof module!=='undefined'&&module.exports){ module.exports=GameLogic;}

/* ===== ブラウザUI（Nodeでは実行しない） ===== */
if (typeof document !== 'undefined') {
  const SAVE_PREFIX = 'gundam-rissiden.save.';
  const RECORDS_KEY = 'gundam-rissiden.records';
  let state = null;
  let battle = null;
  let selectedUnit = 'player';
  let selectedPersonId = null;
  let lastFeedback = null;
  const $ = id => document.getElementById(id);
  function esc(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  /* パラメータのバー表示。数値も併記する。色は「良さ」で決める: 50以上=緑(ok)、25以上=黄(warn)、未満=赤(bad)。
     負傷・疲労のように高いほど悪いものは invert=true で良し悪しを反転させる。 */
  function meterHtml(label, value, invert){
    const v = clamp(Math.round(value), 0, 100);
    const level = invert? 100 - v: v;
    const cls = level >= 50? 'ok': (level >= 25? 'warn': 'bad');
    return '<div class="meter"><span class="meter-label">'+label+'</span><span class="bar"><i class="'+cls+'" style="width:'+v+'%"></i></span><span class="meter-val">'+v+'</span></div>';
  }
  /* 日常行動の結果フィードバック用: 実行前後の state 差分から「何が変わったか」を組み立てる（表示専用）。
     ロジック側の戻り値には手を入れず UI 側で差分を取るため、セーブ形式・ルールに影響しない。 */
  function actionSnapshot(){
    if(!state) return null;
    return { hp:state.hp, injury:state.injury, fatigue:state.fatigue, morale:state.morale, supply:state.supply,
      money:state.money, influence:state.influence, favor:state.favor, condition:state.unit.condition,
      stats:Object.assign({}, state.stats), career:Object.assign({}, state.career),
      people: state.people.map(p=>({ id:p.id, name:p.name, trust:p.trust, affection:p.affection })) };
  }
  function actionChanges(before){
    if(!before || !state) return [];
    const out=[];
    const num=(label, b, a)=>{ const d=a-b; if(d) out.push(label+(d>0?'+':'')+d); };
    for(const k of Object.keys(state.stats)) num(STAT_LABELS[k]||k, before.stats[k]||0, state.stats[k]);
    num('体力', before.hp, state.hp); num('負傷', before.injury, state.injury); num('疲労', before.fatigue, state.fatigue);
    num('士気', before.morale, state.morale); num('補給', before.supply, state.supply); num('機体状態', before.condition, state.unit.condition);
    num('資金', before.money, state.money); num('影響力', before.influence, state.influence); num('好感', before.favor, state.favor);
    const careerLabels={ special:'特殊部隊適性', captain:'艦長適性', politician:'政治家適性' };
    for(const k of Object.keys(careerLabels)) num(careerLabels[k], before.career[k]||0, state.career[k]||0);
    for(const bp of before.people){
      const p=findPerson(state, bp.id); if(!p) continue;
      const d=[];
      if(p.trust!==bp.trust) d.push('信頼'+(p.trust-bp.trust>0?'+':'')+(p.trust-bp.trust));
      if(p.affection!==bp.affection) d.push('好感'+(p.affection-bp.affection>0?'+':'')+(p.affection-bp.affection));
      if(d.length) out.push(p.name+'：'+d.join(' '));
    }
    return out;
  }
  function saveToSlot(slot){ if(!state) return; localStorage.setItem(SAVE_PREFIX+slot, serializeState(state)); }
  function loadFromSlot(slot){ const raw=localStorage.getItem(SAVE_PREFIX+slot); if(!raw) return null; try{ return parseState(raw);}catch(e){ alert(e.message); return null; } }
  function listSaves(){ return [0,1,2,3].map(slot=>{ const raw=localStorage.getItem(SAVE_PREFIX+slot); if(!raw) return {slot,empty:true}; try{ const s=parseState(raw); return {slot,empty:false,name:s.name,faction:s.faction,date:monthLabel(s.monthIdx),rank:rankName(s)};}catch(e){ return {slot,empty:false,error:true}; } }); }
  function listRecords(){ return normalizeRecords(localStorage.getItem(RECORDS_KEY)); }
  function addRecord(rec){ const all=listRecords(); all.unshift(rec); localStorage.setItem(RECORDS_KEY, JSON.stringify(all.slice(0,50))); }
  function deleteRecord(id){ localStorage.setItem(RECORDS_KEY, JSON.stringify(listRecords().filter(r=>r.id!==id))); }
  function autosave(){ saveToSlot(0); }
  function personAvatar(p){
    /* 生成ポートレート（assets.js）があればそれを表示し、無ければ従来のSVGアバターにフォールバックする */
    const key='person'+String(p.id).charAt(0).toUpperCase()+String(p.id).slice(1);
    const src=(typeof window!=='undefined'&&window.GAME_ASSETS)?window.GAME_ASSETS[key]:null;
    if(src) return '<img class="avatar" src="'+src+'" alt="'+esc(p.name)+'のイラスト">';
    return '<svg viewBox="0 0 60 60" class="avatar" aria-hidden="true"><rect width="60" height="60" rx="10" fill="hsl('+p.hue+',45%,82%)"/><circle cx="30" cy="24" r="11" fill="#f6d7b0"/><path d="M18 22 Q30 8 42 22 L42 16 Q30 6 18 16 Z" fill="hsl('+p.hue+',40%,35%)"/><path d="M14 60 Q30 38 46 60 Z" fill="hsl('+p.hue+',50%,45%)"/></svg>';
  }
  /* 機体名→機体絵（assets.js）の対応。量産型モビルスーツ（改）は連邦量産型の絵を共用する */
  const UNIT_ART = { '量産型モビルスーツ':'unitZeon1', '改良型モビルスーツ':'unitZeon2', '高機動モビルスーツ':'unitZeon3', '61式戦車（訓練仕様）':'unitFedTank', '戦闘機・支援車両混成':'unitFedAir', '量産型モビルスーツ（連邦）':'unitFedMs', '量産型モビルスーツ（改）':'unitFedMs', '試作型モビルスーツ':'unitFedProto' };
  function unitArtImg(unit, painted, colorValue){
    /* 機体絵はベース名で引く。専用カラー塗装で unit.name に「（○○の専用機）」が付いても
       絵が消えないようにするため（片山指摘 2026-12-19 第3弾・項目2）。
       塗装は絵の差し替えではなく、パーソナルカラーの枠色を絵に重ねて色味を反映する。 */
    const key=UNIT_ART[unitBaseName(unit.name)];
    const src=(key&&typeof window!=='undefined'&&window.GAME_ASSETS)?window.GAME_ASSETS[key]:null;
    if(!src) return '';
    return '<img class="unit-art'+(painted?' painted':'')+'" src="'+src+'" alt="'+esc(unit.name)+'のイラスト"'
      +(painted&&colorValue?' style="outline:3px solid '+esc(colorValue)+';outline-offset:-3px"':'')+'>';
  }
  function renderSaves(el){
    el.innerHTML=listSaves().map(s=> s.empty
      ? '<div class="save-row"><span>スロット'+s.slot+(s.slot===0?'（オート）':'')+'：空</span></div>'
      : '<div class="save-row"><span>スロット'+s.slot+(s.slot===0?'（オート）':'')+'：'+esc(s.name||'破損')+' / '+esc(s.date||'')+' / '+esc(s.rank||'')+'</span><button data-load="'+s.slot+'">読込</button>'+'<button data-del="'+s.slot+'">削除</button>'+'</div>').join('');
    el.querySelectorAll('[data-load]').forEach(b=>b.onclick=()=>{ const s=loadFromSlot(Number(b.dataset.load)); if(s){ state=s; battle=null; selectedPersonId=null; lastFeedback=null; closeFolds(); showGame(); }});
    el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ const slot=Number(b.dataset.del); if(needsSaveConfirm(listSaves(),'delete',slot) && !window.confirm('オートセーブ（スロット0）を削除します。現在の人生の自動保存が消えます。よろしいですか？')) return; localStorage.removeItem(SAVE_PREFIX+slot); renderAll(); });
  }
  function renderRecords(el){
    const recs=listRecords();
    el.innerHTML=recs.length? recs.map(r=>'<div class="record"><strong>'+esc(r.name)+'</strong>（'+esc(r.faction==='zeon'?'ジオン':'連邦')+'）'+esc(r.endingTitle)+'<br>'+esc(r.date)+' / '+esc(r.rank)+' / 功績'+r.merit+' 撃破'+r.kills+' 出撃'+r.sorties+' 歴史改変'+r.history+'<details><summary>年表</summary>'+(r.timeline||[]).map(t=>'<div>'+esc(t.date)+'：'+esc(t.text)+'</div>').join('')+'</details><button data-delrec="'+esc(r.id)+'">記録を削除</button></div>').join('') : '<p>人生記録はまだない。</p>';
    el.querySelectorAll('[data-delrec]').forEach(b=>b.onclick=()=>{ deleteRecord(b.dataset.delrec); renderAll(); });
  }
  /* 折りたたみを初期状態（閉）へ戻す。戦死・終戦で自動で開いた人生記録が、次の人生へ持ち越されないため */
  function closeFolds(){ const rf=$('records-fold'); if(rf) rf.open=false; const sf=$('save-fold'); if(sf) sf.open=false; }
  function showTitle(){ $('title-screen').style.display='block'; $('game-screen').style.display='none'; renderSaves($('title-saves')); renderRecords($('title-records')); }
  function showGame(){ $('title-screen').style.display='none'; $('game-screen').style.display='block'; renderAll(); }
  function renderAll(){
    if(!state){ showTitle(); return; }
    $('status').innerHTML='<h2>'+esc(state.name)+'（'+esc(rankName(state))+'）</h2>'
      +'<div class="grid2"><span>'+monthLabel(state.monthIdx)+'</span><span>陣営：'+(state.faction==='zeon'?'ジオン':'連邦')+'</span>'
      +'<span>配属：'+esc(state.assignment)+'</span><span>行動残り：'+state.ap+(state.missionDone||(battle&&!battle.finished)?'（出撃済み）':'')+'</span>'
      +'<span>資金：'+state.money+' 功績：'+state.merit+' 撃破：'+state.kills+' 出撃：'+state.sorties+'</span><span>歴史改変度：'+state.history+' 戦況：'+state.warScore+'</span>'
      +'<span>機体：'+esc(state.unit.name)+'</span><span>好感：'+state.favor+' 影響力：'+state.influence+'</span></div>'
      +'<div class="meters">'
      + meterHtml('体力', state.hp, false)
      + meterHtml('負傷', state.injury, true)
      + meterHtml('疲労', state.fatigue, true)
      + meterHtml('士気', state.morale, false)
      + meterHtml('補給', state.supply, false)
      + meterHtml('機体状態', state.unit.condition, false)
      +'</div>'
      +'<div class="stats">'+Object.entries(state.stats).map(([k,v])=>'<span>'+(STAT_LABELS[k]||k)+'：'+v+'</span>').join(' ')+'</div>'
      +'<div>進路適性 特殊:'+state.career.special+' 艦長:'+state.career.captain+' 政治:'+state.career.politician+(state.flags.careerPath?' / 選択済:'+esc(state.assignment):'')+'</div>'
      +'<div class="unit-box" style="border-color:'+esc(state.color)+'">機体カラー：<span class="color-chip" style="background:'+esc(state.color)+'"></span>'+esc(state.colorName)+(state.customPaint?'（専用カラー）':'')+unitArtImg(state.unit, state.customPaint, state.color)+'</div>';
    $('war-report').textContent=warReport(state);
    $('people').innerHTML=state.people.map(p=>'<div class="person">'+personAvatar(p)+'<div><strong>'+esc(p.name)+'</strong>（'+esc(p.role)+'）<br>'+esc(p.desc)+'<br>信頼'+p.trust+' 好感'+p.affection+' 競争'+p.rivalry+(state.loverId===p.id?' ♥恋人':'')+'<br><em>'+esc(p.hair)+'</em></div></div>').join('');
    /* 話す相手の選択はコンボボックスではなく、ポートレートのカードをタップして選ぶ形にする。
       ポートレートが無い人物は personAvatar のSVGフォールバックがそのままカードに出る。
       選択の保持は「生存している人物」だけを対象にし、戦死者が選ばれたまま日常行動でAPを無駄にしない。 */
    if(!state.people.some(p=>p.id===selectedPersonId && p.alive)) { const firstAlive=state.people.find(p=>p.alive); selectedPersonId = firstAlive? firstAlive.id: null; }
    $('person-picker').innerHTML=state.people.map(p=>'<button type="button" class="person-card'+(p.id===selectedPersonId?' sel':'')+'" data-person="'+esc(p.id)+'"'+(p.alive?'':' disabled')+'>'+personAvatar(p)+'<span class="person-card-name">'+esc(p.name)+'</span><span class="person-card-role">'+esc(p.role)+(p.alive?'':'（戦死）')+'</span><span class="person-card-role">信頼'+p.trust+' 好感'+p.affection+(state.loverId===p.id?' ♥恋人':'')+'</span></button>').join('');
    /* 選択変更はカードの枠表示だけを切り替える（全体再描画でフォーカスを失わないため） */
    $('person-picker').querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{ selectedPersonId=b.dataset.person; $('person-picker').querySelectorAll('.person-card').forEach(c=>c.classList.toggle('sel', c.dataset.person===selectedPersonId)); });
    $('daily-actions').innerHTML=DAILY_ACTIONS.map(a=>'<button data-action="'+a.id+'" '+(state.phase!=='daily'||state.ap<=0||battle?'disabled':'')+'>'+a.name+'<small>'+a.desc+'</small></button>').join('');
    /* 日常行動の結果は、行動ボタンのすぐ下のフィードバック欄に強調表示する。
       成功時はメッセージ＋パラメータ変化のチップ＋行動残りを出し、失敗時（資源不足など）は
       理由を警告色で出す。上の #message だけではタップ位置から離れて気づけないため。 */
    const fbEl=$('action-feedback');
    if(fbEl){
      /* フラッシュアニメーションは行動直後の描画だけ（fresh）。再描画のたびに光り直さないため */
      fbEl.innerHTML= lastFeedback? '<div class="feedback '+(lastFeedback.ok?'ok':'ng')+(lastFeedback.fresh?' fresh':'')+'" role="status"><p class="feedback-msg">'+(lastFeedback.ok?'✔ 行動した：':'✖ 行動できなかった：')+esc(lastFeedback.message)+'</p>'
        +(lastFeedback.changes && lastFeedback.changes.length? '<p class="feedback-changes">'+lastFeedback.changes.map(c=>'<span class="chip">'+esc(c)+'</span>').join('')+'</p>': '')
        +(lastFeedback.ok? '<p class="feedback-ap">今月の行動残り：'+state.ap+'回（この行動は下の「記録」にも残っている）</p>': '')
        +'</div>': '';
      if(lastFeedback) lastFeedback.fresh=false;
    }
    $('daily-actions').querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{
      let target=selectedPersonId;
      if(b.dataset.action==='career') target=$('career-select').value;
      const before=actionSnapshot();
      const r=dailyAction(state,b.dataset.action,target);
      lastFeedback={ ok:r.ok, message:r.message, changes: r.ok? actionChanges(before): [], fresh:true };
      autosave(); renderAll();
      const fb=$('action-feedback'); if(fb) fb.scrollIntoView({ block:'nearest' });
    });
    const isTactical=TACTICAL_MONTHS.includes(state.monthIdx);
    /* 出撃先行時の警告帯: 出撃するとその月の日常行動は終了する仕様を、出撃前に常時見える形で知らせる。
       出撃済み・戦術SLG進行中（再開表示）・戦死・終戦のときは出さない。残り行動が0なら警告ではなく「出撃できます」の案内にする。 */
    const sortieWarning= state.missionDone || (battle && !battle.finished) || state.phase==='dead' || state.phase==='ended' ? ''
      : state.ap>0 ? '<p class="sortie-warning">⚠ 先に出撃すると、今月の日常行動は終了します（残り'+state.ap+'回）。日常行動を終えてから出撃してください。</p>'
      : '<p class="sortie-note">今月の日常行動は終了しています。出撃できます。</p>';
    /* 出撃前ブリーフィング: 方針選択の前に、任務の種別・戦況・必須かどうか・位置づけを示す。
       内容は missionBriefing（既存データからのみ生成）に委ね、ここでは表示だけを行う。 */
    const bf = missionBriefing(state);
    const briefingHtml = '<div class="briefing"><h4>任務ブリーフィング：'+esc(bf.title)+'</h4>'
      +'<p>時期：'+esc(bf.dateLabel)+'／種別：'+(bf.kind==='tactical'?'大作戦（戦術SLG）':'通常任務（局面戦闘）')+'／'+esc(bf.requiredText)+'</p>'
      +'<p>戦況：'+esc(bf.situation)+'</p>'
      +(bf.historyBonus? '<p>位置づけ：この大作戦で勝利すると、歴史改変度が+'+bf.historyBonus+'する。</p>': '<p>位置づけ：通常任務。戦果は功績と戦況に反映される。</p>')
      +'<p>自軍：'+esc(bf.unitName)+'（機体状態'+bf.unitCondition+'）／補給'+bf.supply+'</p></div>';
    /* 出撃後デブリーフィング: 戦果・損害・変化を1枚にまとめ、ここから「翌月へ」ボタンへ誘導する。
       内容は missionDebrief（lastResult と現在の state からのみ生成）に委ね、ここでは表示だけを行う。
       結果だけを唐突に出さず、人生記録など下の要素へ視線が流れないよう、このパネルが結果表示の中心になる。 */
    const db = state.missionDone? missionDebrief(state): null;
    const debriefHtml = db? '<div class="debrief" id="debrief"><h4>'+esc(db.title)+'（'+esc(db.dateLabel)+'）</h4>'
      +'<p class="debrief-outcome '+db.outcome+'">'+esc(db.outcomeLabel)+'</p>'
      +'<p>'+esc(db.summary)+'</p>'
      +'<ul class="debrief-list">'
      +'<li>戦果：撃破'+db.kills+'／功績+'+db.merit+'／資金+'+db.moneyGain+'</li>'
      +'<li>損害：体力-'+db.damage+'／機体状態-'+db.unitDamage+'</li>'
      +(db.historyGain? '<li>歴史改変度 +'+db.historyGain+'（現在'+db.history+'）</li>': '')
      +(db.promoted? '<li>昇進：'+esc(db.rank)+'に昇進した</li>': '')
      + db.newMedals.map(m=>'<li>勲章「'+esc(m)+'」を授与された</li>').join('')
      +'</ul>'
      +(db.dead? '<p class="debrief-dead">戦死した。この人生は下の「人生記録」に残る。</p>': '')
      +'</div>': '';
    $('mission').innerHTML= state.phase==='dead' ? (debriefHtml || '<p>戦死した。人生記録を確認しよう。</p>')
      : state.phase==='ended' ? '<p>終戦。エピローグ：'+esc(state.endingTitle||'')+'</p>'
      : state.missionDone ? debriefHtml+'<button id="next-month" class="next-month-btn">'+(db && db.finalMonth? '終戦へ進む': '翌月へ進む')+'</button>'
      : isTactical ? sortieWarning+briefingHtml+'<button id="start-tactical">戦術SLG開始</button>'
      : sortieWarning+briefingHtml+'<p>方針を選んで出撃。</p>'+encounterChoices(state).map(c=>'<button data-choice="'+c.id+'">'+esc(c.name)+'<small>'+esc(c.desc)+'</small></button>').join('');
    $('mission').querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{ if(state.ap>0 && !window.confirm('出撃しますか？ 残りの日常行動'+state.ap+'回は使えなくなります。')) return; const r=resolveEncounter(state,b.dataset.choice); $('message').textContent=r.ok?r.result.summary:r.message; afterMission(); });
    const nm=$('next-month'); if(nm) nm.onclick=()=>{ const r=advanceMonth(state); lastFeedback=null; $('message').textContent=r.message; if(r.record) addRecord(r.record); autosave(); renderAll(); };
    const st=$('start-tactical'); if(st){ st.textContent=battle&&!battle.finished?'戦術SLG再開':'戦術SLG開始'; st.onclick=()=>{ if((!battle||battle.finished) && state.ap>0 && !window.confirm('出撃しますか？ 残りの日常行動'+state.ap+'回は使えなくなります。')) return; if(!battle||battle.finished){ battle=createTactical(state); selectedUnit='player'; } renderBattle(); }; }
    /* 進路分岐: 条件・現在の適性・メリット/デメリット・磨きの要否を careerInfo（実装準拠）から表示する。
       適性が条件ではないこと（磨きは必須ではない）もここで明示する（片山指摘 2026-12-19 第3弾・項目4/5）。 */
    const ci=careerInfo(state);
    $('career-box').innerHTML= ci.available && !ci.chosen && state.phase!=='dead' && state.phase!=='ended' ? '<h3>進路分岐</h3><p class="career-note">'+esc(ci.note)+'</p>'+ci.paths.map(p=>'<div class="career-card"><button data-career="'+p.id+'">'+esc(p.name)+'に進む</button><p>条件：'+esc(p.requirement)+'</p><p>現在の適性：'+p.aptitude+'（関連能力 '+esc(p.statLabel)+'：'+p.statValue+'）</p><p>メリット：'+esc(p.merit)+'</p><p>デメリット：'+esc(p.demerit)+'</p><p>磨き：'+esc(p.polish)+'</p></div>').join('') : '';
    $('career-box').querySelectorAll('[data-career]').forEach(b=>b.onclick=()=>{ const r=chooseCareer(state,b.dataset.career); $('message').textContent=r.message; autosave(); renderAll(); });
    $('log').innerHTML=state.log.slice(-40).reverse().map(l=>'<div>['+esc(l.date)+'] '+esc(l.text)+'</div>').join('');
    /* 人生記録は普段は折りたたんでおく（出撃直後に不用意に目に入らないようにするため）。
       戦死・終戦のときだけ自動で開き、記録を確認する導線を残す。 */
    const rf=$('records-fold'); if(rf && (state.phase==='dead' || state.phase==='ended')) rf.open=true;
    renderSaves($('game-saves'));
    renderRecords($('game-records'));
    if(battle) renderBattle(); else $('battle').innerHTML='';
  }
  function afterMission(){
    if(state.phase==='dead'){ addRecord(makeRecord(state)); }
    lastFeedback=null; /* 出撃後は日常行動フィードバックを残さない（行動残り表示が残ると行動できそうに見えるため） */
    autosave(); renderAll();
    /* 出撃後はデブリーフィングへ視線を誘導する（人生記録など下の要素が目に入る位置まで流れないようにする） */
    const d=$('debrief'); if(d) d.scrollIntoView({ behavior:'smooth', block:'start' });
  }
  function renderBattle(){
    if(!battle){ $('battle').innerHTML=''; return; }
    /* 選択中ユニットの移動可能範囲・攻撃範囲をハイライトする（算出は tacticalRangeInfo、ルールは不変）。
       移動済みのユニットには移動範囲を、攻撃済みのユニットには攻撃範囲を出さない（できると誤解させないため）。 */
    const range=tacticalRangeInfo(battle, selectedUnit);
    const su=range.unit;
    const moveSet=new Set((su&&!su.moved? range.moveCells: []).map(c=>c.x+','+c.y));
    const atkSet=new Set((su&&!su.acted? range.attackCells: []).map(c=>c.x+','+c.y));
    const targetSet=new Set(su&&!su.acted? range.targets: []);
    let cells='';
    for(let y=0;y<battle.h;y++) for(let x=0;x<battle.w;x++){
      const u=battle.units.find(v=>v.hp>0&&v.x===x&&v.y===y);
      const key=x+','+y;
      let cls='cell '+(u?(u.side==='ally'?'ally':'enemy'):'');
      if(u&&u.id===selectedUnit) cls+=' sel';
      if(u&&u.id==='player') cls+=' is-player';
      if(!u&&moveSet.has(key)) cls+=' movable';
      if(!u&&atkSet.has(key)) cls+=' inrange';
      if(u&&u.side==='enemy'&&targetSet.has(u.id)) cls+=' targetable';
      /* コマは名前＋HPミニバー＋数値で表示し、自機には「自機」タグと金の内枠を付けて見分けやすくする */
      const hpPct= u? clamp(Math.round(u.hp / u.maxHp * 100), 0, 100): 0;
      cells+='<button class="'+cls+'" data-x="'+x+'" data-y="'+y+'" data-unit="'+(u?u.id:'')+'">'
        +(u? '<span class="piece-name">'+esc(u.name.length<=3? u.name: u.name.slice(0,2))+'</span>'
          +(u.id==='player'? '<span class="piece-tag">自機</span>': '')
          +'<span class="piece-hp"><i style="width:'+hpPct+'%"></i></span>'
          +'<span class="piece-num">'+u.hp+'</span>': '')
        +'</button>';
    }
    const unitInfo= su? '<p class="unit-info">選択中：'+esc(su.name)+' HP'+su.hp+'/'+su.maxHp+' 移動力'+su.move+' 射程'+su.range+'マス'+(su.moved?' 移動済み':'')+(su.acted?' 攻撃済み':'')+'</p>'
      +'<p class="legend">盤面の色：<span class="lg-movable">■</span>移動可能範囲 <span class="lg-inrange">■</span>攻撃範囲（射程'+su.range+'マス以内） <span class="lg-target">■</span>攻撃できる敵</p>': '';
    /* 案内文はユニットの行動状態に合わせる（移動済みなのに「マスで移動」と出して誤解させないため） */
    const helpText= !su? '<p>自軍ユニットを選んでください。</p>'
      : su.acted? '<p>このユニットは行動済み。別の自軍ユニットを選ぶか、ターン終了を押してください。</p>'
      : su.moved? '<p>移動は済んでいる。攻撃できる敵（赤枠）をクリックで攻撃。</p>'
      : '<p>自軍ユニットを選んで、青い空きマスで移動、攻撃できる敵（赤枠）をクリックで攻撃。</p>';
    /* 盤面の背景は戦場種別（battle.field: 宇宙=星空、地表=地形）で切り替える。背景は表示専用でルールには使わない */
    const fieldLabel= battle.field==='ground'? '地表': '宇宙';
    const opName= (typeof MAJOR_OPS!=='undefined' && MAJOR_OPS[state.monthIdx])? MAJOR_OPS[state.monthIdx].name: '';
    $('battle').innerHTML='<h3>戦術SLG（'+battle.w+'x'+battle.h+'）ターン'+battle.turn+'</h3>'
      +'<p class="field-label">戦場：'+fieldLabel+(opName?'（'+esc(opName)+'）':'')+'</p>'
      +'<div class="board field-'+battle.field+'" style="grid-template-columns:repeat('+battle.w+',1fr)">'+cells+'</div>'
      + unitInfo
      + helpText
      +'<button id="auto-btn">オートで決着</button> <button id="endturn-btn">ターン終了（敵ターン）</button> <button id="finish-btn">現在の戦況で終了（撤退）</button>'
      +'<div class="battle-log">'+battle.log.slice(-12).map(esc).join('<br>')+'</div>';
    $('battle').querySelectorAll('.cell').forEach(c=>c.onclick=()=>{
      const uid=c.dataset.unit, x=Number(c.dataset.x), y=Number(c.dataset.y);
      const u=battle.units.find(v=>v.id===uid);
      if(u&&u.side==='ally'){ selectedUnit=uid; renderBattle(); return; }
      if(u&&u.side==='enemy'){ const r=tacticalAttack(battle,selectedUnit,uid); $('message').textContent=r.ok?'攻撃した。':r.message; if(r.ok&&!battle.finished&&allAlliesActed(battle)){ tacticalEndTurn(battle); $('message').textContent='敵ターンが終わった。'; } if(battle.finished){ const f=finishTactical(state,battle); $('message').textContent=f.ok?f.result.summary:f.message; battle=null; afterMission(); return; } renderBattle(); return; }
      const r=tacticalMove(battle,selectedUnit,x,y); $('message').textContent=r.ok?'移動した。':r.message; renderBattle();
    });
    $('auto-btn').onclick=()=>{ const f=tacticalAuto(state,battle); $('message').textContent=f.ok?f.result.summary:f.message; battle=null; afterMission(); };
    $('finish-btn').onclick=()=>{ const f=finishTactical(state,battle,{retreat:true}); $('message').textContent=f.ok?f.result.summary:f.message; battle=null; afterMission(); };
    $('endturn-btn').onclick=()=>{ tacticalEndTurn(battle); if(battle.finished){ const f=finishTactical(state,battle); $('message').textContent=f.ok?f.result.summary:f.message; battle=null; afterMission(); return; } renderBattle(); };
  }
  function fillSelect(id, values){ $(id).innerHTML=values.map(v=>'<option>'+esc(v)+'</option>').join(''); }
  document.addEventListener('DOMContentLoaded',()=>{
    fillSelect('origin',ORIGINS); fillSelect('motive',MOTIVES); fillSelect('specialty',SPECIALTIES);
    $('color').innerHTML=COLORS.map(c=>'<option value="'+c.value+'">'+c.name+'</option>').join('');
    $('new-game').onclick=()=>{
      if(needsSaveConfirm(listSaves(),'new-game',0) && !window.confirm('オートセーブ（スロット0）に既存の人生があります。新しい人生を始めると上書きされます。よろしいですか？')) return;
      state=createState({ name:$('player-name').value, faction:$('faction').value, origin:$('origin').value, motive:$('motive').value, specialty:$('specialty').value, color:$('color').value, seed:Date.now()>>>0 });
      battle=null; selectedPersonId=null; lastFeedback=null; closeFolds(); autosave(); showGame();
    };
    $('save-manual').onclick=()=>{ const slot=Number($('slot-select').value); if(needsSaveConfirm(listSaves(),'overwrite',slot) && !window.confirm('スロット'+slot+'には既存のセーブがあります。上書きしますか？')) return; saveToSlot(slot); renderAll(); $('message').textContent='手動セーブした。'; };
    $('back-title').onclick=()=>{ autosave(); state=null; battle=null; selectedPersonId=null; lastFeedback=null; showTitle(); };
    document.querySelectorAll('img[data-asset]').forEach(img=>{ const src=window.GAME_ASSETS?window.GAME_ASSETS[img.getAttribute('data-asset')]:null; if(src){ img.src=src; img.classList.add('on'); } });
    showTitle();
  });
}
