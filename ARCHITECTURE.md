# しくみの解説（ARCHITECTURE）

このページが「何で」「どうやって」動いているかをまとめた資料です。
ふだんの運用（更新ボタンの押し方など）は [README.md](README.md) を見てください。

## 全体像

サーバーもデータベースもありません。**データを 1 日 1 回 JSON ファイルに書き出し、それを静的なページが読み込んで地図に描く**だけの構成です。

```mermaid
flowchart LR
  A[iNaturalist API] -->|毎日 JST 5:00<br>GitHub Actions が実行| B[fetch/ Python]
  B -->|変換して書き出し| C[docs/data/observations.geojson<br>docs/data/meta.json]
  C -->|変更があればコミット| D[GitHub リポジトリ main]
  D -->|docs/ をそのまま公開| E[GitHub Pages]
  E --> F[閲覧者のブラウザ<br>MapLibre GL JS で描画]
  F -->|地図タイル| G[OpenStreetMap / 地理院タイル]
  F -->|写真| H[iNaturalist の写真サーバー]
```

| 役割 | 使っているもの | 費用 |
|---|---|---|
| 観測データの元 | [iNaturalist](https://www.inaturalist.org/) のプロジェクト（公開 API） | 無料 |
| データの取得・変換 | Python 3.11 + `requests` | — |
| 毎日の自動実行 | GitHub Actions（`.github/workflows/update.yml`） | public リポジトリなら無料 |
| ページの公開 | GitHub Pages（`main` ブランチの `docs/` フォルダ） | 無料 |
| 地図の描画 | [MapLibre GL JS](https://maplibre.org/) 5.24.1（CDN から読み込み） | 無料・オープンソース |
| 背景地図 | OpenStreetMap、地理院タイル（淡色・標準・写真） | 無料（出典表示が必要） |
| 分類アイコン | [PhyloPic](https://www.phylopic.org/) の画像（`docs/icons/`） | 無料（作者ごとのライセンス） |
| 書体 | Zen Kaku Gothic New（Google Fonts） | 無料 |

**ビルド工程はありません。** npm も bundler も使っておらず、`docs/` の HTML・CSS・JavaScript（ES モジュール）がそのままブラウザで動きます。

## ファイル構成

```
rakuno-ikimono-map/
├─ fetch/                     データ取得（Python）
│  ├─ fetch_inat.py           iNaturalist API から取得して docs/data に書き出す
│  └─ transform.py            API の観測データ → GeoJSON への変換（純粋関数）
├─ tests/                     Python のテスト（pytest）
├─ docs/                      ★ GitHub Pages で公開されるフォルダ
│  ├─ index.html              ページの骨組み（パネル・ボタン・ダイアログ）
│  ├─ style.css               見た目すべて
│  ├─ data/
│  │  ├─ observations.geojson 観測データ（自動更新）
│  │  └─ meta.json            更新日時・件数
│  ├─ icons/                  分類（綱）ごとのアイコンと manifest.json、CREDITS.md
│  └─ js/
│     ├─ app.js               起動・状態管理・各部品のつなぎ役
│     ├─ map.js               MapLibre の地図、マーカー、ポップアップ、背景地図
│     ├─ panels.js            パネル・凡例・グラフ/表・写真の拡大表示の描画
│     ├─ layout.js            パネルのドラッグ移動・折りたたみ・位置の保存
│     ├─ gallery.js           写真ギャラリーと図鑑（地図と切り替えて表示）
│     ├─ model.js             絞り込み・集計・URL 変換などの純粋関数（DOM に触らない）
│     └─ model.test.mjs       model.js のテスト（Node の標準テストランナー）
└─ .github/workflows/update.yml   自動更新とテストの設定
```

## 1. データの取得（`fetch/`）

`python -m fetch.fetch_inat` で次の順に動きます。

1. **観測を全件取得**: `GET https://api.inaturalist.org/v1/observations?project_id=…&locale=ja` を 200 件ずつページ送りで取得。`locale=ja` で和名（`preferred_common_name`）が日本語になります。
2. **分類情報を取得**: 観測に出てくる taxon ID をまとめて `GET /v1/taxa/{id,id,…}`（30 件ずつ）で取り、綱・目・科・属の名前（学名と和名）を得ます。
3. **GeoJSON に変換**（`transform.py`）: 1 観測 = 1 Point Feature。主なプロパティ:
   - `common_name` / `scientific_name` / `taxon_rank`
   - `class_scientific`, `class_common` … `genus_*`（分類の各階層）
   - `observed_on`, `fiscal_year`（4 月始まりの年度）
   - `photo_url`（medium サイズ）, `photo_license`, `user_login`, `obscured`, `observation_url`
4. **安全装置**: 取得が 0 件、または前回より 2 割以上減ったときは API 側の異常とみなして**上書きしません**（失敗として止まる）。
5. **変更があるときだけ書き出し**、`meta.json` の更新日時も更新します。

### 公開しない情報

- 観測者の本名（`user.name`）は含めず、iNaturalist のユーザー名だけを使います。
- ライセンスが付いていない写真（All rights reserved）は `photo_url` を空にして表示しません。
- 位置がぼかされた観測（希少種など）は、iNaturalist が返すぼかし済みの座標をそのまま使い、ポップアップに「位置はぼかされています」と出します。

## 2. 自動更新（GitHub Actions）

`.github/workflows/update.yml` に 2 つのジョブがあります。

| ジョブ | いつ | 何をする |
|---|---|---|
| `update` | 毎日 20:00 UTC（JST 5:00）と手動実行 | `fetch_inat` を実行し、`docs/data` に変化があれば bot がコミット・プッシュ |
| `test` | `main` へのプッシュ時（データ更新のコミットは除く） | `pytest` と `node --test "docs/js/*.test.mjs"` |

データ更新のコミットがプッシュされると GitHub Pages が自動で再公開するので、ページへの反映まで人の操作は要りません。

## 3. 画面（`docs/`）

### 起動の流れ（`app.js`）

1. URL の `#` 以降（共有リンク）を読み、絞り込み・地図の位置・表示設定を復元
2. `observations.geojson`・`meta.json`・アイコン一覧を並行して取得
3. MapLibre の地図を作成（`map.js` の `createMap`）
4. `onFiltersChanged()` で絞り込みを適用し、地図とすべてのパネルを描画

状態は `app.js` の `state` ひとつにまとまっていて、**絞り込みが変わったら `onFiltersChanged()` を呼んで全部描き直す**という単純な作りです。データが 1,000 件規模なので、差分更新をしなくても十分速く動きます。

### 地図（`map.js` + MapLibre GL JS）

MapLibre GL JS は、ブラウザの WebGL で地図を描くオープンソースのライブラリです（Mapbox GL JS から分かれたもの）。このページでは次のように使っています。

- **背景地図**: 4 種類のラスタータイル（OSM、地理院 淡色・標準・写真）をすべて読み込み、選ばれたもの以外は `visibility: none` にして切り替えます。
- **観測データ**: GeoJSON ソースとして登録し、`cluster: true` で近くの点をまとめます。
  - ズーム 13 以下ではまとめた件数を緑の丸（クラスター）で表示し、14 以上で 1 件ずつ表示します（`CLUSTER_MAX_ZOOM`）。
  - クラスターをクリックすると、まとまりがほどけるズームまで寄ります。
- **マーカーのレイヤー**（どれも同じ GeoJSON ソースを使い、フィルターで出し分け）:
  - `obs-dot`: 分類の色の丸（circle レイヤー）
  - `obs-icon`: PhyloPic アイコン（symbol レイヤー。アイコンがある綱だけ）
  - `obs-label`: 和名ラベル（symbol レイヤー、ズーム 16 以上）。重なるラベルは MapLibre が自動で間引きます。
- **和名の文字**: MapLibre は文字をフォント画像（glyph）で描きます。英数字は MapLibre のデモ用 glyph を使い、日本語は `localIdeographFontFamily` で端末のフォントを使って描きます（日本語の glyph をダウンロードしなくて済む）。
- **写真モード**: WebGL のレイヤーではなく、`maplibregl.Marker` で HTML の `<button><img></button>` を地図に重ねています。地図が止まるたびに `querySourceFeatures` で画面内の点を取り直し、足りないマーカーを足して不要なものを消します（最大 400 個）。写真はサムネイル（75px 四方）を使います。
- **マーカー表示の切り替え**（アイコン／丸／写真）は、上の 3 レイヤーのフィルターを書き換えて行います。

### パネルと部品（`panels.js`, `layout.js`）

| 部品 | 中身 |
|---|---|
| 絞り込み・件数 | 綱→目→科→属のプルダウン（上位を変えると下位はリセット）、期間、年度別件数 |
| 種一覧 | 複数選択（チェック式）。「絞り込み結果」と「地図に映っている種」のタブ |
| 凡例 | 表示中の綱と件数。クリックでその綱だけ表示 |
| 選択中の条件 | 地図上部のチップ。個別に外す・すべて解除 |
| 背景・表示 | マーカー表示、背景地図、パネル配置のリセット |
| グラフ・表 | 観測数・種数・観測者数、月別・綱別・上位種の棒グラフ（HTML と CSS で描画。グラフ用のライブラリは使っていない）、検索・並べ替え・CSV 保存ができる表 |
| 写真の拡大 | ポップアップや表の写真をクリックで全画面表示。同じ種の写真を ← → で送れる |

### 写真ギャラリーと図鑑（`gallery.js`）

画面上部の「地図／写真／図鑑」で切り替えます。どちらも地図と同じ絞り込みが効き、地図の上に全画面で重ねて表示します（地図は裏で動いたまま）。

- **写真**: 写真付きの観測を年月ごと（または「月ごと」で季節ごと）に並べます。タイルの大きさは観測 ID から決まる 4 種類（通常・横長・縦長・大）で、CSS Grid の `grid-auto-flow: dense` で隙間を詰めて配置します。写真の縦横比を読み込まなくても形が決まるので、読み込み中にレイアウトがずれません。
- **図鑑**: 1 種 1 枚のカード。代表写真、観測数、初めて記録された日、月ごとの観測数の小さな棒を表示します。カーソルを合わせるとその種の写真（最大 8 枚）が約 1 秒ごとに切り替わります（2 枚の画像を重ねたクロスフェード）。
- どちらも約 160 件ずつ描き、下までスクロールしたら続きを描きます（`IntersectionObserver`）。
- 写真をクリックすると拡大表示になり、「地図でこの場所を見る」で地図に戻ってその地点のポップアップを開きます。
- ホバーの動きはマウス操作のときだけ有効で、端末の「視差効果を減らす」設定では動きを止めます。

`layout.js` はパネルの見出しをドラッグして移動・折りたたむ処理です。位置と開閉はブラウザの `localStorage` に保存されます（スマホ幅では下からのシート表示になり、ドラッグは無効）。

### 共有リンク（URL）

絞り込みと地図の状態は、変わるたびに URL の `#` 以降へ書き込まれます（`history.replaceState` を使うので、ブラウザの「戻る」の履歴は増えません）。

```
#class=Aves&sp=Turdus+eunomus|Emberiza+cioides&from=2026-04-01&map=16.3/43.0705/141.508&m=dot&bm=osm
```

| キー | 意味 |
|---|---|
| `class` `order` `family` `genus` | 分類の絞り込み（学名） |
| `sp` | 選んだ種（学名を `\|` 区切り） |
| `from` `to` | 期間（YYYY-MM-DD） |
| `map` | ズーム/緯度/経度 |
| `m` | マーカー表示（`icon` / `dot` / `photo`） |
| `bm` | 背景地図（`osm` / `gsi-pale` / `gsi-std` / `gsi-photo`） |
| `v` | 表示中の画面（`gallery` / `zukan`。地図のときは省略） |

変換は `model.js` の `encodeHash` / `decodeHash` で行い、不正な値は無視します。

### ブラウザに保存しているもの（`localStorage`）

| キー | 中身 |
|---|---|
| `basemap` | 最後に選んだ背景地図 |
| `markerMode` | 最後に選んだマーカー表示 |
| `panel:<パネルID>` | パネルの位置と開閉 |

共有リンクで指定があればそちらを優先します。どちらもなければ、背景は OSM、マーカーは丸で始まります。

## 4. テスト

```bash
python -m pytest -q                 # 取得・変換（fetch/）
node --test "docs/js/*.test.mjs"    # 絞り込み・集計・URL 変換など（docs/js/model.js）
```

画面の描画（DOM や地図）は自動テストしていません。ロジックはできるだけ `model.js` の純粋関数に寄せ、そこをテストする方針です。画面を変えたときは、ローカルで開いて目で確認してください。

```bash
python -m http.server 8000 -d docs   # http://localhost:8000/ を開く
```

## 5. よく触りそうな場所

| やりたいこと | 場所 |
|---|---|
| 和名ラベルを出し始めるズームを変える | `docs/js/map.js` の `LABEL_MIN_ZOOM` |
| クラスター（緑の丸）でまとめるズームを変える | `docs/js/map.js` の `CLUSTER_MAX_ZOOM` |
| 分類の色を変える | `docs/js/map.js` の `CLASS_COLORS` |
| 背景地図を追加する | `docs/js/map.js` の `BASEMAPS`（サムネイルは `style.css` の `.bm-<id>`） |
| アイコンを追加する | `docs/icons/` に画像を置き、`manifest.json` と `CREDITS.md` に追記 |
| 初期表示のマーカー・背景を変える | `docs/js/app.js` の `state.view`、`docs/js/map.js` の `DEFAULT_BASEMAP` |
| パネルの初期の開閉を変える | `docs/js/app.js` の `setupPanels({...})` |
| 色・余白・書体 | `docs/style.css` 冒頭の `:root` の変数 |
| 対象の iNaturalist プロジェクトを変える | `fetch/fetch_inat.py` の `PROJECT_ID` |

## 6. 外部サービスへの依存と注意点

| 依存先 | 止まったら | 注意 |
|---|---|---|
| iNaturalist API | その日の自動更新が失敗し、前日のデータのまま表示 | 短時間に大量アクセスしないよう、取得の間に待ち時間を入れている |
| GitHub Actions | 自動更新が止まる | 60 日間リポジトリに変更がないと定期実行が自動停止する（README 参照） |
| jsDelivr（MapLibre の CDN） | 地図が表示されない | バージョンを URL で固定している |
| OpenStreetMap タイル | OSM の背景が出ない（ほかの背景に切り替えれば見られる） | 公式タイルは利用規約上、アクセスの多いサイトでの利用は推奨されていない。アクセスが増えたら地理院タイルを初期表示にするのが無難 |
| 地理院タイル | 地理院の背景が出ない | 出典表示が必要（地図右下に自動で表示） |
| MapLibre デモ用 glyph | 学名など英数字のラベルとクラスターの数字が出ない | 日本語は端末のフォントで描くので影響しない |
| Google Fonts | 書体が端末の標準フォントになる（動作には影響なし） | — |
