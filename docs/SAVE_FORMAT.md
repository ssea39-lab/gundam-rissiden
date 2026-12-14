# セーブ形式 v1

「宇宙世紀立志伝」試作版のセーブデータ形式。Museスペース版 slot0 の実データ構造を正とし、`src/game.js` の `validateSave` / `serializeState` / `parseState` がこの形式を検証する。

## スキーマ

トップレベルは JSON オブジェクト。`v: 1` が必須。

| フィールド | 型 | 説明 |
|---|---|---|
| v | number | セーブ形式バージョン（1） |
| name | string | 主人公名 |
| faction | "fed" \| "zeon" | 陣営 |
| origin | string | 出身 |
| motive | string | 入隊理由 |
| specialty | string | 得意分野 |
| color / colorName | string | パーソナルカラー（CSS色 / 表示名） |
| customPaint | boolean | 専用カラー塗装済みか |
| monthIdx | number | 0〜15（0=U.C.0078年10月、15=U.C.0080年1月） |
| ap | number | 今月の日常行動残り回数 |
| phase | string | daily / result / dead / ended 等の進行状態 |
| stats | object | pilot, shoot, melee, command, wit, politics, charm, mechanic（各 number） |
| hp / injury / fatigue / morale | number | 体力・負傷・疲労・士気 |
| money | number | 資金 |
| merit / kills / sorties | number | 功績・撃破数・出撃数 |
| rankIdx | number | 階級インデックス |
| unit | object | name, kind, power, armor, speed, condition |
| assignment | string | 配属 |
| supply / favor / influence | number | 補給・上層部の好感・影響力 |
| history | number | 歴史改変度 |
| warScore | number | 戦況スコア |
| people | array | 人物一覧（下記） |
| flags | object | 任意フラグ（例: careerPath） |
| log | array | {date, text, kind} の記録 |
| medals | array | 勲章名 |
| nt / ntAwakened | boolean | NT素養・覚醒 |
| career | object | special, captain, politician の適性ポイント |
| rng | number | 決定的疑似乱数の状態 |
| lastResult | object \| null | 直近の戦闘結果 |
| missionDone | boolean | 今月の出撃完了 |
| loverId | string \| null | 恋人の人物ID |
| endingTitle | string \| null | 終了時の称号 |

### people の要素

{id, name, role, desc, trust, affection, rivalry, alive, injured, hue, hair, lines[]}。恋愛成立時は `romance: true` が付く場合がある（任意フィールド）。

## 検証仕様（2026-12-14 厳密化）

v1 の意味（フィールドの定義）は変えず、検証だけを厳密化した。`validateSave` は必須キーの有無に加え、次を検証し、不正な場合は `parseState` が「セーブ形式エラー」を投げて読み込みを拒否する。

- `monthIdx` は 0〜15 の整数、`ap` は 0〜3 の整数、`rankIdx` は 0〜7 の整数
- `hp` / `injury` / `fatigue` / `morale` / `supply` / `favor` / `influence` / `history` は 0〜100 の数値、`warScore` は -100〜100、`money` は 0 以上、`merit` / `kills` / `sorties` は 0 以上の整数、`rng` は 0〜4294967295 の整数
- `stats` の8項目は 0〜100 の数値
- `unit` は name / kind が文字列、power / armor / speed が 0 以上の数値、condition が 0〜100
- `career` は special / captain / politician の3キーが 0 以上の数値
- `people` の各要素は id / name が空でない文字列、trust / affection / rivalry が 0〜100、alive が真偽値、lines が文字列1件以上の配列
- `log` の各要素は date / text が文字列
- `customPaint` / `missionDone` / `ntAwakened` は真偽値。`nt` は真偽値または数値（スペース版の数値形式も許容）。`loverId` は文字列または null、`endingTitle` は文字列または null、`lastResult` はオブジェクト（配列含む）または null
- JSONとして読めない入力も「セーブ形式エラー」として拒否する

検証の厳密化は「キーの有無」から「中身が使えること」への変更であり、形式の意味変更ではないため v は 1 のまま据え置く。スペース版 slot0 の実データ（nt 数値、people.hair 数値、lastResult 配列、endingTitle 空文字）はこの検証を通る。

人生記録（`gundam-rissiden.records`）はセーブ形式とは別に扱う。配列でないJSONや timeline を欠く記録が混ざっていても描画を止めないよう、読み込み時に空配列へのフォールバックと項目の補正を行う（`normalizeRecords`）。

## 互換性方針

- v1 の必須フィールドを欠くデータは読み込まない（`parseState` が例外を投げる）。
- 任意フィールドの追加（例: people.romance、flags のキー追加）は v1 のまま許容する。
- 必須フィールドの意味変更・削除・型変更を行う場合は v を上げ、旧形式からの移行手順を本書に追記する。
- スペース版と本実装の間でセーブを移す場合は、v1 JSON をそのまま受け渡す（本実装は localStorage、スペース版はサーバ側アクション経由）。

## 保存先（本実装）

- スロット: localStorage キー `gundam-rissiden.save.0`〜`.3`（0=オートセーブ、1〜3=手動）
- 人生記録: localStorage キー `gundam-rissiden.records`（記録オブジェクトの配列。各記録は name, faction, endingTitle, date, rank, merit, kills, sorties, history, medals, timeline を持つ）
