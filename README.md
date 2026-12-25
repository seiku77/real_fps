# 第七廃工廠

ブラウザで動く、リアル志向の一人称視点シューティング。PC・スマートフォン・VRヘッドセット（WebXR）で遊べます。ビルド不要です。

## 起動

```
node tools/serve.mjs 8080
```

`http://localhost:8080` を開きます。

- **作戦開始**：廃工場の敷地で、6波の敵部隊をすべて排除する
- **射撃訓練**：90秒間、立ち上がる鋼板を撃ち倒す
- **銃のカスタマイズ**：照準器・銃口・握り・弾倉・ライト/レーザー・銃床・塗装を選ぶ。性能も変わり、選択は端末に保存される（VRでも可）

操作はタイトルの「操作方法」にあります。画質が「自動」のときは、重い環境で解像度を自動で下げます。

## VRで遊ぶ

WebXRは **HTTPS** か **localhost** でしか動きません。Meta Quest では次のどちらかです。

1. このフォルダーをHTTPSの静的ホスティングに置き、Quest のブラウザで開く。GitHub Pages なら Settings → Pages で「Deploy from a branch」、このブランチ、`/ (root)` を選ぶだけでよい（リポジトリの公開か有料プランが必要）
2. Quest をUSBでPCにつなぎ、開発者モードで `adb reverse tcp:8080 tcp:8080` を実行し、Quest のブラウザで `http://localhost:8080` を開く

手元の証明書を使う場合は `node tools/serve.mjs 8443 --https cert.pem key.pem`。

| 操作 | 内容 |
|---|---|
| 右トリガー | 射撃 |
| 左グリップ | 銃身に添えて両手で構える（反動が減る） |
| B | 弾倉を外す。設定で手動にした場合は、腰で左グリップを握って弾倉を取り、銃に差し込む |
| A | 初弾の装填 / 武器の切り替え |
| X / Y | 連射・単射 / ライト・レーザー |
| 左トリガー | 押して手榴弾を持ち、腕を振って離す |
| スティック | 左：移動（押し込みで走る）、右：向き（押し込みで屈む） |

## 中身

| 場所 | 内容 |
|---|---|
| `src/gfx.js` | 描画：焼き込み間接光＋太陽光、光の筋、ブルーム、露出 |
| `src/weapons.js` | 弾道（初速・空気抵抗・落下・貫通）、銃の動作、手榴弾 |
| `src/loadout.js` `src/custom.js` | 部品の一覧と性能への影響、カスタマイズ画面 |
| `src/enemy.js` | 敵AI：視覚と聴覚、遮蔽、制圧、回り込み |
| `src/rig.js` | 兵士の動作生成とラグドール |
| `src/vr.js` | WebXR |
| `tools/*.py` | テクスチャ・地形・銃・兵士・効果音の生成（Blender の `bpy` を使用） |

テスト（サーバー起動中に実行。`npm i` と Playwright が必要）：`npm test`

## 素材のライセンス

- テクスチャと空：Poly Haven / ambientCG（CC0、npm `aframe-enviropacks` / `fitout-assets` 経由。後者は `tools/fitout.py` で展開）
- 人体の元データ：MakeHuman（CC0）
- 銃・建物・効果音：このリポジトリの `tools/` で生成
- ライブラリ：three.js（MIT）、three-mesh-bvh（MIT）
