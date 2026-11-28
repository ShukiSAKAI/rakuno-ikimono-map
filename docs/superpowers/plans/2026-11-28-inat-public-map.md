# 酪農学園大学 生き物探し 公開マップ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iNaturalist プロジェクトの観測を、毎日自動更新される GitHub Pages の公開地図ページとして AGOL なしで公開する。

**Architecture:** Python スクリプト（GitHub Actions で毎日実行）が iNaturalist API から観測と分類情報を取得し、`docs/data/observations.geojson` と `docs/data/meta.json` に書き出してコミットする。`docs/` 配下の静的 HTML/JS（ビルド工程なし、CDN 読み込み）が GeoJSON を読み、MapLibre でクラスター/アイコン表示、パネルで絞り込み・件数・種一覧・グラフ・表を出す。絞り込みなどの純粋ロジックは `docs/js/model.js` に分離して Node の組み込みテストで検証する。

**Tech Stack:** Python 3.11 + requests（pytest は開発時のみ）、MapLibre GL JS 5.x、Chart.js 4.x、国土地理院タイル（淡色地図）、GitHub Actions、GitHub Pages、Node 22（`node --test` でテスト）。

**Spec:** `c:\Users\ssaka\Dev\iNaturalist_to_ArcGIS\docs\superpowers\specs\2026-11-28-inat-public-map-design.md`

## Global Constraints

- 新リポジトリの場所: `c:\Users\ssaka\Dev\rakuno-ikimono-map`（既存フォルダ `iNaturalist_to_ArcGIS` は変更しない。spec と plan を新リポジトリの `docs/superpowers/` にコピーする）
- GitHub: `ShukiSAKAI/rakuno-ikimono-map`、**public**。Pages は main ブランチの `/docs` から配信。公開 URL: `https://shukisakai.github.io/rakuno-ikimono-map/`
- iNaturalist プロジェクト: `biodiversity-of-rakuno-gakuen-university-hokkaido-japan`、`locale=ja`
- API マナー: ページ間 0.2 秒待機、`per_page=200`、分類は 30 件ずつ `/v1/taxa/{ids}`、User-Agent は `rakuno-ikimono-map (+https://github.com/ShukiSAKAI/rakuno-ikimono-map)`
- 公開データに **`user_name` と写真の `attribution` 文字列を含めない**（`attribution` は本名を含むことがある）。観測者は `user_login` のみ。
- 年度は 4 月始まり（2026-03-31 → 2025 年度、2026-04-01 → 2026 年度）
- 更新: cron `0 20 * * *`（JST 05:00）＋ `workflow_dispatch`。データに差分がなければコミットしない。
- 背景地図: `https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png`、maxzoom 18、出典 `<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>`
- 公開リポジトリに入れない: AGOL の client_id / item ID、exe、旧 CSV・dbf・サンプル JSON、`.superpowers/`
- UI は日本語のみ。コードは MIT。ライセンス表記は README とページの「このページについて」に記載。
- `docs/` 内の JS は ES modules、ビルドなし。外部ライブラリは CDN（unpkg / jsDelivr）でバージョンを固定（実装時点の最新 5.x / 4.x を確認して固定）。

## Review Focus

1. **写真のライセンスが null（All rights reserved）の観測** → 写真を表示せず「iNaturalist で見る」リンクのみ。（Task 1 のテスト `test_photo_without_license_is_not_published`、Task 4 の `popupModel` テスト）
2. **観測日がない観測** → 地図には出すが年度カードの集計外、日付絞り込みが有効なときは除外。（Task 1 `test_missing_observed_on`、Task 4 `applyFilters` テスト）
3. **taxon がない／綱が不明な観測**（未同定）→ 「未分類」として表示・集計され、落ちない。（Task 1 `test_observation_without_taxon`、Task 4 `classKey` テスト）
4. **API が途中で失敗した日**（5xx・タイムアウト）→ 既存データを壊さずに Actions が失敗として終了。（Task 2 `test_main_does_not_overwrite_on_fetch_error`）
5. **位置がぼかされた観測（`obscured: true`）** → そのまま表示し、ポップアップに「位置はぼかされています」。（Task 1 `test_obscured_flag`、Task 4 `popupModel` テスト）

---

## File Structure

```
rakuno-ikimono-map/
├─ README.md                      Task 3
├─ LICENSE                        Task 3 (MIT, ShukiSAKAI, 2026)
├─ .gitignore                     Task 1
├─ requirements.txt               Task 1 (requests)
├─ requirements-dev.txt           Task 1 (pytest)
├─ fetch/
│   ├─ __init__.py
│   ├─ transform.py               Task 1 純粋関数（API の dict → GeoJSON Feature）
│   └─ fetch_inat.py              Task 2 通信・書き出し・main
├─ tests/
│   ├─ fixtures.py                Task 1 テスト用の観測 dict を作る関数
│   ├─ test_transform.py          Task 1
│   └─ test_fetch_inat.py         Task 2
├─ .github/workflows/update.yml   Task 3
└─ docs/                          GitHub Pages
    ├─ index.html                 Task 5
    ├─ style.css                  Task 5
    ├─ js/model.js                Task 4 純粋ロジック
    ├─ js/model.test.mjs          Task 4
    ├─ js/map.js                  Task 5 地図・クラスター・アイコン・ポップアップ
    ├─ js/panels.js               Task 6 絞り込み・件数・種一覧・グラフ・表
    ├─ js/app.js                  Task 5/6 起動・状態管理
    ├─ data/observations.geojson  Task 2 で生成
    ├─ data/meta.json             Task 2 で生成
    └─ icons/manifest.json, *.svg|png, CREDITS.md   Task 7
```

---

### Task 1: リポジトリ作成と観測→GeoJSON 変換

**Files:**
- Create: `.gitignore`, `requirements.txt`, `requirements-dev.txt`, `fetch/__init__.py`, `fetch/transform.py`, `tests/fixtures.py`, `tests/test_transform.py`
- Copy: spec と本 plan を `docs/superpowers/specs/`・`docs/superpowers/plans/` へ

**Interfaces:**
- Produces（`fetch/transform.py`）:
  - `RANKS = ["kingdom", "phylum", "class", "order", "family", "genus"]`
  - `fiscal_year(observed_on: str | None) -> int | None`
  - `observation_to_feature(obs: dict, taxa: dict[int, dict]) -> dict | None` — 座標がなければ `None`
  - `build_feature_collection(observations: list[dict], taxa: dict[int, dict]) -> dict` — `obs_id` で重複除去、`obs_id` 昇順で安定ソート
  - Feature の `properties` キー（この名前・この集合で固定。後続タスクが参照する）:
    `obs_id, observed_on, fiscal_year, common_name, scientific_name, taxon_rank, taxon_id, kingdom_scientific, kingdom_common, phylum_scientific, phylum_common, class_scientific, class_common, order_scientific, order_common, family_scientific, family_common, genus_scientific, genus_common, quality_grade, user_login, photo_url, photo_license, obs_license, obscured, observation_url`
  - `geometry`: `{"type": "Point", "coordinates": [lon, lat]}`（小数 6 桁に丸める）

- [ ] **Step 1: リポジトリ初期化**

```bash
mkdir /c/Users/ssaka/Dev/rakuno-ikimono-map && cd /c/Users/ssaka/Dev/rakuno-ikimono-map && git init -b main
python -m venv .venv && .venv/Scripts/python -m pip install requests pytest
```
`.gitignore`: `.venv/`, `__pycache__/`, `.pytest_cache/`, `.superpowers/`, `*.exe`, `*.dbf`, `*.csv`

- [ ] **Step 2: 失敗するテストを書く**（`tests/fixtures.py` に `make_obs(**overrides) -> dict` と `make_taxon(id, rank, name, common, ancestors=[]) -> dict` を用意。API 実物の形: `geojson.coordinates=[lon,lat]`, `photos[0]={"url": ".../square.jpg", "license_code": "cc-by-nc", "attribution": "(c) Real Name, ..."}`, `user={"login","name"}`, `obscured`, `license_code`）

```python
def test_fiscal_year_boundaries():
    assert fiscal_year("2026-03-31") == 2025
    assert fiscal_year("2026-04-01") == 2026
    assert fiscal_year(None) is None
    assert fiscal_year("") is None

def test_feature_basic_fields():
    f = observation_to_feature(make_obs(), taxa_fixture())
    p = f["properties"]
    assert f["geometry"]["coordinates"] == [141.507788, 43.068716]
    assert p["photo_url"].endswith("/medium.jpg")
    assert p["photo_license"] == "cc-by-nc"
    assert p["class_scientific"] == "Aves" and p["class_common"] == "鳥綱"
    assert p["observation_url"] == "https://www.inaturalist.org/observations/1"

def test_no_personal_name_published():
    p = observation_to_feature(make_obs(), taxa_fixture())["properties"]
    assert "user_name" not in p and "attribution" not in p
    assert "Real Name" not in json.dumps(p, ensure_ascii=False)
    assert p["user_login"] == "tester"

def test_photo_without_license_is_not_published():
    p = observation_to_feature(make_obs(photo_license=None), taxa_fixture())["properties"]
    assert p["photo_url"] is None and p["photo_license"] is None

def test_missing_observed_on():
    p = observation_to_feature(make_obs(observed_on=None), taxa_fixture())["properties"]
    assert p["observed_on"] is None and p["fiscal_year"] is None

def test_observation_without_taxon():
    p = observation_to_feature(make_obs(taxon=None), {})["properties"]
    assert p["class_scientific"] is None and p["scientific_name"] is None

def test_obscured_flag():
    assert observation_to_feature(make_obs(obscured=True), taxa_fixture())["properties"]["obscured"] is True

def test_no_coordinates_returns_none():
    assert observation_to_feature(make_obs(geojson=None), taxa_fixture()) is None

def test_collection_dedupes_and_sorts():
    fc = build_feature_collection([make_obs(id=2), make_obs(id=1), make_obs(id=2)], taxa_fixture())
    assert fc["type"] == "FeatureCollection"
    assert [f["properties"]["obs_id"] for f in fc["features"]] == [1, 2]
```

- [ ] **Step 3: 失敗を確認** — `.venv/Scripts/python -m pytest tests/test_transform.py -v` → ImportError で FAIL
- [ ] **Step 4: `fetch/transform.py` を実装** — 分類系統の解決と写真 URL の `square→medium` 置換は既存 `inat_overwrite_manual copy.py` の `observation_to_record` / `extract_photo_url` のロジックを移植。`common_name` は taxa 詳細の `preferred_common_name` を優先。pandas は使わない。
- [ ] **Step 5: 通過を確認** — 同コマンドで全 PASS
- [ ] **Step 6: コミット** — `git add -A && git commit -m "feat: iNaturalist 観測を GeoJSON Feature に変換"`

---

### Task 2: 取得・書き出し・main

**Files:**
- Create: `fetch/fetch_inat.py`, `tests/test_fetch_inat.py`

**Interfaces:**
- Consumes: Task 1 の `build_feature_collection`
- Produces:
  - `fetch_observations(project_id: str, session: requests.Session) -> list[dict]`（`total_results` まで全ページ。HTTP エラーは例外のまま上げる）
  - `fetch_taxa(taxon_ids: Iterable[int], session) -> dict[int, dict]`（30 件ずつ。**チャンク失敗は例外を上げる**＝既存コードの握りつぶしをやめる）
  - `write_if_changed(path: Path, data: dict) -> bool`（UTF-8、`ensure_ascii=False`、`separators=(",", ":")`、内容が同じなら書かずに False）
  - `main(out_dir: Path = Path("docs/data")) -> int`：取得→変換→`observations.geojson` を `write_if_changed`。変化した時だけ `meta.json` = `{"updated_at": ISO8601(JST), "count": int, "project_id": str}` を書く。正常終了 0。
  - 実行: `python -m fetch.fetch_inat`

- [ ] **Step 1: 失敗するテストを書く**（`requests.Session` は monkeypatch したフェイクで、ページ 1=200 件・ページ 2=3 件を返す）

```python
def test_fetch_observations_pages_until_total(fake_session): assert len(fetch_observations("p", fake_session)) == 203
def test_fetch_taxa_chunks_by_30(fake_session): fetch_taxa(range(1, 62), fake_session); assert fake_session.taxa_calls == 3
def test_write_if_changed(tmp_path):
    p = tmp_path / "a.json"
    assert write_if_changed(p, {"x": 1}) is True
    assert write_if_changed(p, {"x": 1}) is False
def test_main_writes_meta_only_on_change(tmp_path, fake_session_factory): ...  # 2 回実行して meta.json の mtime が変わらない
def test_main_does_not_overwrite_on_fetch_error(tmp_path, failing_session_factory):
    (tmp_path / "observations.geojson").write_text("OLD", encoding="utf-8")
    with pytest.raises(requests.HTTPError): main(tmp_path)
    assert (tmp_path / "observations.geojson").read_text(encoding="utf-8") == "OLD"
```
（`main` はテストからセッションを差し替えられるよう、モジュール変数 `SESSION_FACTORY = requests.Session` を経由する）

- [ ] **Step 2: 失敗を確認** — `.venv/Scripts/python -m pytest tests/test_fetch_inat.py -v` → FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通過を確認** — `.venv/Scripts/python -m pytest -v` 全 PASS
- [ ] **Step 5: 実データで実行** — `.venv/Scripts/python -m fetch.fetch_inat` → `docs/data/observations.geojson` の feature 数が `total_results`（現在約 1,247）から座標なしを引いた数に近いこと、`grep -c '"user_name"' docs/data/observations.geojson` が 0
- [ ] **Step 6: コミット** — `git add -A && git commit -m "feat: iNaturalist から取得して docs/data に書き出す"`

---

### Task 3: 自動更新ワークフロー・README・LICENSE

**Files:**
- Create: `.github/workflows/update.yml`, `README.md`, `LICENSE`

**Interfaces:**
- Consumes: `python -m fetch.fetch_inat`、`requirements.txt`

- [ ] **Step 1: `update.yml`** — `on: schedule: cron "0 20 * * *"` と `workflow_dispatch`。`permissions: contents: write`。`concurrency: update-data`。手順: checkout → setup-python 3.11（pip cache）→ `pip install -r requirements.txt` → `python -m fetch.fetch_inat` → `git status --porcelain docs/data` が空なら終了、そうでなければ `github-actions[bot]` として `git commit -m "data: 自動更新 YYYY-MM-DD"` して push。テストジョブ（`pytest` と `node --test "docs/js/*.test.mjs"`）を別ジョブとして push 時にも実行。
- [ ] **Step 2: README** — 日本語。内容: ページ URL／仕組みの図（iNaturalist → Actions → docs/data → Pages）／手動更新の方法（Actions タブ → update → Run workflow）／**更新が止まった時**（60 日停止時は Actions タブで workflow を選び「Enable workflow」）／GitHub Pages の有効化手順（Settings → Pages → Branch: main, /docs）／後輩に引き継ぐ時（Settings → Collaborators に追加）／データ・写真ライセンス（iNaturalist の各ライセンス、確認時点で CC BY-NC）・アイコン（`docs/icons/CREDITS.md`）・背景地図（地理院タイル）のクレジット／ローカル開発（venv、pytest、`python -m http.server -d docs`）。
- [ ] **Step 3: LICENSE** — MIT、`Copyright (c) 2026 ShukiSAKAI`。コードにのみ適用される旨を README に。
- [ ] **Step 4: 検証** — `python -c "import yaml,sys; yaml.safe_load(open('.github/workflows/update.yml'))"`（PyYAML が無ければ venv に一時インストール）でエラーなし。実際の動作確認は Task 8。
- [ ] **Step 5: コミット** — `git commit -m "ci: 毎日の自動更新と README"`

---

### Task 4: 画面ロジック（純粋関数）

**Files:**
- Create: `docs/js/model.js`, `docs/js/model.test.mjs`

**Interfaces:**
- Consumes: Task 1 の Feature properties キー
- Produces（`docs/js/model.js`、すべて `export`）:
  - `UNCLASSIFIED = "未分類"`
  - `FILTER_LEVELS = ["class", "order", "family", "genus", "species"]`（species は `scientific_name`、ラベルは和名＋学名）
  - `classKey(props) -> string` — `class_scientific ?? UNCLASSIFIED`
  - `applyFilters(features, filters) -> features` — `filters = { class, order, family, genus, species, dateFrom, dateTo }`（各 `string|null`、日付は `"YYYY-MM-DD"`、両端含む）。日付指定ありで `observed_on` が null のものは除外。
  - `optionsFor(features, level, filters) -> Array<{value, label, count}>` — その level より上位の選択だけを適用した候補、件数降順
  - `countByFiscalYear(features) -> Array<{year, count}>` — 年度昇順、`fiscal_year` null は除外
  - `speciesList(features, query) -> Array<{scientific_name, common_name, class_scientific, count}>` — 件数降順、`query` は和名・学名の部分一致（大文字小文字無視）
  - `countByClass(features) -> Array<{key, label, count}>` — パイチャート用（label は `class_common ?? class_scientific ?? UNCLASSIFIED`）
  - `popupModel(props) -> {title, subtitle, date, photo: {url, credit}|null, obscured: boolean, link}` — `credit = "写真: {user_login} ({ライセンス表記})"`、ライセンス表記は先頭の `cc-` を `CC ` に、残りを大文字にする（`cc-by-nc → "CC BY-NC"`, `cc0 → "CC0"`）。`photo_url` が null なら `photo: null`。

- [ ] **Step 1: 失敗するテストを書く**（`node:test` + `node:assert/strict`。最小 Feature を作る `f(props)` ヘルパー）

```js
test("年度別件数", () => assert.deepEqual(countByFiscalYear([f({fiscal_year:2025}), f({fiscal_year:2026}), f({fiscal_year:2026}), f({fiscal_year:null})]), [{year:2025,count:1},{year:2026,count:2}]));
test("綱で絞ると目の候補が絞られる", () => { /* Aves/Passeriformes と Insecta/Odonata → class=Aves の order 候補は Passeriformes のみ */ });
test("日付範囲は両端含み、observed_on null は除外", () => { /* 2026-04-01..2026-04-30 で 04-01, 04-30 を含み null を除外 */ });
test("taxon なしは未分類", () => assert.equal(classKey({class_scientific:null}), "未分類"));
test("種一覧の検索は和名・学名の部分一致", () => { /* "ホオジロ" と "emberiza" の両方でヒット */ });
test("popup: ライセンスなし写真は出さない", () => assert.equal(popupModel({photo_url:null, photo_license:null, user_login:"a"}).photo, null));
test("popup: クレジットとぼかし", () => { const m = popupModel({photo_url:"u", photo_license:"cc-by-nc", user_login:"tester", obscured:true}); assert.equal(m.photo.credit, "写真: tester (CC BY-NC)"); assert.equal(m.obscured, true); });
```

- [ ] **Step 2: 失敗を確認** — `node --test "docs/js/*.test.mjs"` → FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通過を確認** — `node --test "docs/js/*.test.mjs"` 全 PASS
- [ ] **Step 5: コミット** — `git commit -m "feat: 絞り込み・集計ロジック"`

---

### Task 5: 地図ページ（地図・クラスター・アイコン・ポップアップ）

**Files:**
- Create: `docs/index.html`, `docs/style.css`, `docs/js/map.js`, `docs/js/app.js`, `docs/icons/manifest.json`（この時点では `{}`）

**Interfaces:**
- Consumes: Task 4 の `popupModel`, `classKey`, `applyFilters`
- Produces:
  - `map.js`: `createMap(container: HTMLElement) -> Promise<maplibregl.Map>`、`setObservations(map, features)`（GeoJSON source `obs` を `setData`）、`CLASS_COLORS: Record<string,string>`
  - `app.js`: `state = { features, filters }`、`onFiltersChanged(filters)` が地図と（Task 6 の）パネルを更新

- [ ] **Step 1: `index.html`** — `<title>酪農学園大学 生き物探し マップ</title>`、viewport、MapLibre と Chart.js の CDN（固定バージョン）、地図全面の `#map`、パネル用の空要素 `#panel-filter`（左上）・`#panel-species`（右上）・`#legend`（左下）・`#btn-charts`（右下）。
- [ ] **Step 2: `map.js`** — style は raster source（地理院淡色、Global Constraints の URL・出典）。初期表示は全観測の bounds に fit。GeoJSON source に `cluster: true, clusterMaxZoom: 16, clusterRadius: 50`。レイヤー: `clusters`（circle、全分類共通 1 色 `#3a4f63`、件数で半径を段階的に）、`cluster-count`（symbol、件数テキスト。**glyphs は `https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf` 等で数字が出ることを確認**）、`obs-icon`（symbol、`icon-image` = `["get","class_scientific"]`、manifest にあるもののみ）、`obs-dot`（circle、manifest にないもの、色は `CLASS_COLORS`、未定義は `#888`）。クラスタークリックで `getClusterExpansionZoom` へ easeTo。観測クリックで `popupModel` から HTML（写真、和名、学名、観測日、クレジット、obscured なら「位置はぼかされています」、「iNaturalist で見る」リンク）。HTML 挿入はテキストをエスケープ。
  - `CLASS_COLORS` 初期値（既存 Dashboard の凡例に寄せる）: `Aves:#3a4f63, Insecta:#8b3a3a, Gastropoda:#f2b8c6, Mammalia:#22c5d9, Arachnida:#e377c2, Agaricomycetes:#5b5bd6, Amphibia:#a8325e, Reptilia:#777, Magnoliopsida:#2f7d4f, Liliopsida:#c9a227`
- [ ] **Step 3: `app.js`** — `fetch("data/observations.geojson")` と `data/meta.json` を読み、`createMap`→`setObservations`。
- [ ] **Step 4: 検証（ブラウザ）** — `.venv/Scripts/python -m http.server 8000 -d docs` → `http://localhost:8000/`。確認: 背景が地理院淡色で出典表示あり／引きで件数の丸、拡大で点／丸クリックで拡大／点クリックで写真とクレジット付きポップアップ／DevTools コンソールにエラーなし／幅 390px（スマホ）で地図が全面。スクリーンショットを利用者に見せる。
- [ ] **Step 5: コミット** — `git commit -m "feat: 地図とポップアップ"`

---

### Task 6: パネル（絞り込み・件数カード・種一覧・グラフ・表・このページについて）

**Files:**
- Create: `docs/js/panels.js`
- Modify: `docs/js/app.js`, `docs/style.css`, `docs/index.html`

**Interfaces:**
- Consumes: Task 4 の全関数、Task 5 の `setObservations`, `state`, `onFiltersChanged`
- Produces: `renderFilterPanel(el, state, onChange)`, `renderSpeciesPanel(el, features, onPick)`, `renderCharts(dialogEl, features)`, `renderLegend(el, features)`

- [ ] **Step 1: 絞り込み・件数パネル（左上、開閉可）** — 冒頭に「このページについて」（折りたたみ）: 説明 1〜2 文、iNaturalist プロジェクトへのリンクと参加の呼びかけ、「2025年度の調査の一部は Survey123 で記録しており、このページには含まれていません」、最終更新日時（meta.json）、クレジット（観測・写真: iNaturalist の各ライセンス／アイコン: PhyloPic 各作者 → `icons/CREDITS.md`／背景: 地理院タイル）。その下に年度カード（`countByFiscalYear`、絞り込み連動）、綱→目→科→属→種のセレクト（`optionsFor`、上位変更で下位をリセット）、日付の開始・終了、「リセット」ボタン。
- [ ] **Step 2: 種一覧パネル（右上、開閉可）** — 検索ボックス＋ `speciesList`。行は綱アイコン（なければ色の点）・和名・学名・件数。行クリックで species フィルタを設定。
- [ ] **Step 3: グラフ/表（右下ボタン → ダイアログ）** — タブ「パイチャート」（Chart.js、`countByClass`、色は `CLASS_COLORS`）と「表」（和名・学名・綱・科・観測日・リンク、観測日降順、最大 500 行表示＋「iNaturalist で全件を見る」リンク）。
- [ ] **Step 4: 凡例（左下）** — 現在の絞り込み結果に含まれる綱だけ、アイコン or 色の点＋綱の和名。
- [ ] **Step 5: スマホ** — 幅 ≤ 640px でパネルは下からのシート（同時に開くのは 1 つ）。
- [ ] **Step 6: 検証（ブラウザ）** — 綱=鳥綱にすると件数カード・地図・種一覧・パイ・表・凡例がすべて変わる／目の候補が鳥のものだけになる／日付範囲で件数が変わる／リセットで元の件数に戻る／種一覧の検索「ホオジロ」でヒット／390px 幅で操作できる／コンソールにエラーなし。スクリーンショットを利用者に見せ、見た目の調整要望を聞く。
- [ ] **Step 7: コミット** — `git commit -m "feat: 絞り込み・件数・種一覧・グラフ・表パネル"`

---

### Task 7: アイコンとクレジット（利用者からファイル受領後）

**Files:**
- Create: `docs/icons/*.svg|png`, `docs/icons/CREDITS.md`
- Modify: `docs/icons/manifest.json`

**Interfaces:**
- `manifest.json`: `{ "<class_scientific>": "<ファイル名>" }`（例 `"Aves": "aves.svg"`）。`map.js` は起動時にこれを読み `map.addImage` する。

- [ ] **Step 1: ファイル受領** — 利用者に PhyloPic からダウンロードしたアイコンの場所を確認してコピー。綱ごとに 1 つ（鳥綱・昆虫綱・腹足綱・哺乳綱・双子葉植物綱・単子葉植物綱 ほか利用者の指定）。
- [ ] **Step 2: クレジット調査** — 各アイコンの PhyloPic ページを特定し、`CREDITS.md` に「綱／ファイル／作者／ライセンス／PhyloPic URL」の表。NC 系ライセンスがあれば非営利利用であることを明記。特定できないものは利用者に確認（推測で書かない）。
- [ ] **Step 3: 検証（ブラウザ）** — 拡大時に該当綱がアイコンで表示され、manifest にない綱は色の点のまま。凡例・種一覧にも同じアイコン。
- [ ] **Step 4: コミット** — `git commit -m "feat: PhyloPic アイコンとクレジット"`

---

### Task 8: GitHub に公開（利用者の操作を含む）

- [ ] **Step 1: 公開前チェック** — `git ls-files` に exe・csv・dbf・`.superpowers` がない／旧フォルダのスクリプトにある AGOL の client_id と item ID の値で `git grep` して 0 件、`git grep -n user_name docs/data` も 0 件 がコード・データに出ない（README の説明文中の語は可）。
- [ ] **Step 2: 利用者が GitHub で空の public リポジトリ `rakuno-ikimono-map` を作成**（README なし）。手順を案内する。
- [ ] **Step 3: push** — `git remote add origin https://github.com/ShukiSAKAI/rakuno-ikimono-map.git && git push -u origin main`（認証は利用者のブラウザで）。
- [ ] **Step 4: 利用者が Pages を有効化**（Settings → Pages → Deploy from a branch → main / /docs）。
- [ ] **Step 5: 利用者が Actions タブで update を手動実行** → 成功（データ差分がなければコミットなしで成功）。
- [ ] **Step 6: 検証** — `https://shukisakai.github.io/rakuno-ikimono-map/` が表示され、Task 6 Step 6 の確認項目がスマホ実機でも通る。翌朝 JST 05:00 以降に Actions の定期実行履歴を確認。
