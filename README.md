# NEON STRIKE – Tactical FPS

Three.js 製の近未来 FPS ゲーム。外部アセット不要（テクスチャ・サウンド共に手続き生成）。

## 特徴

- **近未来 HUD**: グラスモーフィズム + ネオンカラーの UI/UX
- **タクティカルレーダー**: プレイヤー視点連動のミニマップ + オフスクリーン敵マーカー
- **FPS 体験**: ADS（右クリック）、スプリント、リロードアニメーション、ヘッドショット判定
- **敵 AI**: 視線判定付き近接 / 遠距離攻撃、キルストリーク、被弾方向インジケーター
- **手続き都市**: 6×6 ブロックの街並みを動的生成、昼間ライティング + 影
- **Web Audio API**: 射撃・爆発・足音まで全て合成

## 操作

| キー | 機能 |
|---|---|
| `W A S D` | 移動 |
| `Shift` | スプリント |
| `Space` | ジャンプ |
| `Left Click` | 射撃 |
| `Right Click` | ADS (Aim Down Sight) |
| `R` | リロード |
| `Esc` | ポーズ |

## 起動方法

```bash
python3 -m http.server 8000
# → http://localhost:8000
```

または任意の静的ファイルサーバーで `index.html` を配信。

## ファイル構成

```
├── index.html           HUD / 画面構造
├── css/style.css        近未来HUDスタイル
└── js/
    ├── sound.js         Web Audio API サウンドシステム
    ├── effects.js       トレーサー / スパーク / 爆発
    ├── map.js           手続き都市マップ生成
    ├── enemies.js       敵AI / 射撃 / 視線判定
    ├── ui.js            HUD / ミニマップ / 設定
    └── main.js          ゲームループ / プレイヤー制御
```

## 画質設定

- **LOW**: 影なし / pixelRatio 0.75
- **MEDIUM** (推奨): 簡易影 / 1024x1024 シャドウマップ
- **HIGH**: 2048x2048 シャドウマップ + devicePixelRatio 対応
