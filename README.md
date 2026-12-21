# 酪農学園大学 生き物探し マップ

iNaturalist プロジェクト「[Biodiversity of Rakuno Gakuen University](https://www.inaturalist.org/projects/biodiversity-of-rakuno-gakuen-university-hokkaido-japan)」の観測記録を地図で見られる公開ページです。

**ページ:** https://shukisakai.github.io/rakuno-ikimono-map/

## しくみ

```
iNaturalist ──(毎日 JST 5:00 に GitHub Actions が取得)──▶ docs/data/observations.geojson
                                                              │
                                   GitHub Pages が docs/ をそのまま公開 ◀┘
```

- 取得プログラム: `fetch/`（Python）
- 公開ページ: `docs/`（HTML と JavaScript だけ。ビルド不要）
- 自動更新の設定: `.github/workflows/update.yml`
- データに変化がない日は何もコミットしません。
- 使っている技術（MapLibre GL JS など）やファイルごとの役割は [ARCHITECTURE.md](ARCHITECTURE.md) にまとめています。

## ふだんの運用

何もしなくても毎日自動で更新されます。

### すぐに更新したいとき
1. GitHub のこのリポジトリを開き、上部の **Actions** タブを開く
2. 左の一覧から **update** を選ぶ
3. 右の **Run workflow** → **Run workflow** を押す
4. 1〜2 分で緑のチェックが付けば完了。ページへの反映はさらに 1〜2 分かかります

### 更新が止まったとき
- **60 日間リポジトリに変更がないと、GitHub が定期実行を自動で止めます。**
  Actions タブ → **update** を選ぶ → 黄色い帯の **Enable workflow** を押せば再開します。
- 赤い × が付いている場合は、その実行を開いてエラー内容を確認してください。
  iNaturalist 側の一時的な不調なら、翌日の実行で自動的に直ります。失敗した日は前日のデータがそのまま表示されます。

### 後輩に引き継ぐとき
Settings → Collaborators → **Add people** で後輩の GitHub アカウントを追加すると、更新ボタンの操作や修正ができるようになります。

## 初回の公開手順（一度だけ）
1. GitHub で public リポジトリ `rakuno-ikimono-map` を作成し、このフォルダを push する
2. Settings → Pages → Source: **Deploy from a branch**、Branch: **main** / **/docs** → Save
3. Actions タブで **update** を一度手動実行する

## ライセンスとクレジット
- **プログラムのコード:** MIT License（[LICENSE](LICENSE)）。コードにのみ適用されます。
- **観測データ・写真:** iNaturalist の各観測者に権利があり、それぞれのライセンス（このプロジェクトでは主に CC BY-NC）に従います。ページでは写真ごとに撮影者の iNaturalist ユーザー名とライセンスを表示しています。ライセンスが付いていない写真は表示しません。
- **アイコン:** [PhyloPic](https://www.phylopic.org/) の各作者による。一覧は [docs/icons/CREDITS.md](docs/icons/CREDITS.md)。
- **背景地図:** 絵本の背景と建物の名前は [OpenFreeMap](https://openfreemap.org/) のタイル（データは © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、ODbL）／ほかに OpenStreetMap、[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（淡色地図・標準地図・全国最新写真）
- **書体:** Kiwi Maru・Nunito（Google Fonts、SIL Open Font License）

公開データには観測者の本名は含めず、iNaturalist のユーザー名のみを使っています。

## 開発者向け

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # Windows
.venv/Scripts/python -m pytest -q          # Python のテスト
node --test "docs/js/*.test.mjs"                        # 画面ロジックのテスト
.venv/Scripts/python -m fetch.fetch_inat    # データ取得
.venv/Scripts/python -m http.server 8000 -d docs   # http://localhost:8000/ で確認
```
