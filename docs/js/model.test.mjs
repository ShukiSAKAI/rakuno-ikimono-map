import test from "node:test";
import assert from "node:assert/strict";
import {
  UNCLASSIFIED, classKey, applyFilters, optionsFor, countByFiscalYear,
  speciesList, countByClass, popupModel, countByMonth, summaryStats, toCsv, toggleSpecies, activeFilterCount, thumbUrl, largeUrl, withinBounds, photoSiblings, encodeHash, decodeHash, galleryItems, groupByMonth, speciesCards,
} from "./model.js";

const f = (props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: props });
const EMPTY = { class: null, order: null, family: null, genus: null, species: null, dateFrom: null, dateTo: null };

const bird = (extra = {}) => f({ class_scientific: "Aves", class_common: "鳥綱", order_scientific: "Passeriformes", order_common: "スズメ目",
  family_scientific: "Emberizidae", genus_scientific: "Emberiza", scientific_name: "Emberiza cioides", common_name: "ホオジロ",
  observed_on: "2026-04-01", fiscal_year: 2026, ...extra });
const dragonfly = (extra = {}) => f({ class_scientific: "Insecta", class_common: "昆虫綱", order_scientific: "Odonata", order_common: "トンボ目",
  family_scientific: "Libellulidae", genus_scientific: "Sympetrum", scientific_name: "Sympetrum frequens", common_name: "アキアカネ",
  observed_on: "2025-09-01", fiscal_year: 2025, ...extra });

test("年度別件数", () => {
  assert.deepEqual(
    countByFiscalYear([f({ fiscal_year: 2025 }), f({ fiscal_year: 2026 }), f({ fiscal_year: 2026 }), f({ fiscal_year: null })]),
    [{ year: 2025, count: 1 }, { year: 2026, count: 2 }],
  );
});

test("綱で絞ると目の候補が絞られる", () => {
  const opts = optionsFor([bird(), dragonfly()], "order", { ...EMPTY, class: "Aves" });
  assert.deepEqual(opts.map((o) => o.value), ["Passeriformes"]);
  assert.equal(opts[0].label, "スズメ目");
  assert.equal(opts[0].count, 1);
});

test("候補は件数の多い順", () => {
  const opts = optionsFor([bird(), dragonfly(), dragonfly()], "class", EMPTY);
  assert.deepEqual(opts.map((o) => o.value), ["Insecta", "Aves"]);
});

test("綱で絞り込む", () => {
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, class: "Aves" }).length, 1);
});

test("日付範囲は両端含み、observed_on null は除外", () => {
  const fs = [bird({ observed_on: "2026-04-01" }), bird({ observed_on: "2026-04-30" }), bird({ observed_on: "2026-05-01" }), bird({ observed_on: null })];
  assert.equal(applyFilters(fs, { ...EMPTY, dateFrom: "2026-04-01", dateTo: "2026-04-30" }).length, 2);
  assert.equal(applyFilters(fs, EMPTY).length, 4);
});

test("taxon なしは未分類", () => {
  assert.equal(classKey({ class_scientific: null }), "未分類");
  assert.equal(UNCLASSIFIED, "未分類");
  const opts = optionsFor([f({ class_scientific: null })], "class", EMPTY);
  assert.deepEqual(opts, [{ value: "未分類", label: "未分類", count: 1 }]);
  assert.equal(applyFilters([f({ class_scientific: null }), bird()], { ...EMPTY, class: "未分類" }).length, 1);
});

test("種一覧の検索は和名・学名の部分一致", () => {
  const fs = [bird(), bird(), dragonfly()];
  assert.equal(speciesList(fs, "ホオジロ").length, 1);
  assert.equal(speciesList(fs, "emberiza")[0].count, 2);
  assert.equal(speciesList(fs, "").length, 2);
  assert.equal(speciesList(fs, "")[0].scientific_name, "Emberiza cioides");
});

test("種で絞り込む（複数選択）", () => {
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: ["Sympetrum frequens"] }).length, 1);
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: ["Sympetrum frequens", "Emberiza cioides"] }).length, 2);
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: [] }).length, 2);
});

test("種の選択を切り替える", () => {
  assert.deepEqual(toggleSpecies(null, "A"), ["A"]);
  assert.deepEqual(toggleSpecies(["A"], "B"), ["A", "B"]);
  assert.deepEqual(toggleSpecies(["A", "B"], "A"), ["B"]);
  assert.equal(toggleSpecies(["A"], "A"), null);
});

test("有効な絞り込みの数", () => {
  assert.equal(activeFilterCount(EMPTY), 0);
  assert.equal(activeFilterCount({ ...EMPTY, class: "Aves", species: ["A", "B"], dateFrom: "2026-01-01" }), 4);
});

test("月別件数は 1〜12 月すべて返す", () => {
  const m = countByMonth([bird({ observed_on: "2026-04-01" }), bird({ observed_on: "2025-04-20" }), dragonfly(), f({ observed_on: null })]);
  assert.equal(m.length, 12);
  assert.equal(m[3].count, 2);
  assert.equal(m[8].count, 1);
  assert.equal(m[0].count, 0);
});

test("概要の数値", () => {
  const s = summaryStats([bird({ user_login: "a" }), bird({ user_login: "b" }), dragonfly({ user_login: "a" })]);
  assert.deepEqual(s, { observations: 3, species: 2, observers: 2 });
});

test("CSV はダブルクォートをエスケープし BOM を付ける", () => {
  const csv = toCsv([bird({ common_name: 'ホオ"ジロ' })]);
  assert.ok(csv.startsWith("﻿和名,"));
  assert.ok(csv.includes('"ホオ""ジロ"'));
  assert.equal(csv.trim().split("\n").length, 2);
});

test("サムネイル URL", () => {
  assert.equal(thumbUrl("https://x/photos/1/medium.jpg"), "https://x/photos/1/square.jpg");
  assert.equal(thumbUrl(null), null);
});

test("パイチャート用の綱別件数", () => {
  assert.deepEqual(countByClass([bird(), dragonfly(), dragonfly(), f({ class_scientific: null })]), [
    { key: "Insecta", label: "昆虫綱", count: 2 },
    { key: "Aves", label: "鳥綱", count: 1 },
    { key: "未分類", label: "未分類", count: 1 },
  ]);
});

test("popup: ライセンスなし写真は出さない", () => {
  assert.equal(popupModel({ photo_url: null, photo_license: null, user_login: "a" }).photo, null);
});

test("popup: クレジットとぼかし", () => {
  const m = popupModel({ photo_url: "u", photo_license: "cc-by-nc", user_login: "tester", obscured: true,
    common_name: "ホオジロ", scientific_name: "Emberiza cioides", observed_on: "2026-05-10", observation_url: "L" });
  assert.equal(m.photo.credit, "写真: tester (CC BY-NC)");
  assert.equal(m.photo.url, "u");
  assert.equal(m.obscured, true);
  assert.equal(m.title, "ホオジロ");
  assert.equal(m.subtitle, "Emberiza cioides");
  assert.equal(m.link, "L");
});

test("popup: cc0 と和名なし", () => {
  const m = popupModel({ photo_url: "u", photo_license: "cc0", user_login: "x", scientific_name: "Foo bar", common_name: null });
  assert.equal(m.photo.credit, "写真: x (CC0)");
  assert.equal(m.title, "Foo bar");
});

test("選択中の値は候補から消えても残る（件数 0）", () => {
  const opts = optionsFor([bird({ observed_on: "2026-04-01" }), dragonfly({ observed_on: "2025-09-01" })], "class",
    { ...EMPTY, class: "Insecta", dateFrom: "2026-01-01" });
  const ins = opts.find((o) => o.value === "Insecta");
  assert.ok(ins, "Insecta が候補に残る");
  assert.equal(ins.count, 0);
  assert.equal(ins.label, "昆虫綱");
});

test("拡大表示用の写真 URL", () => {
  assert.equal(largeUrl("https://x/photos/1/medium.jpg"), "https://x/photos/1/large.jpg");
  assert.equal(largeUrl(null), null);
});

test("範囲内の観測だけ数える", () => {
  const a = f({ scientific_name: "A" }); a.geometry.coordinates = [141.5, 43.07];
  const b = f({ scientific_name: "B" }); b.geometry.coordinates = [141.6, 43.2];
  const inBox = withinBounds([a, b], { west: 141.4, south: 43.0, east: 141.55, north: 43.1 });
  assert.deepEqual(inBox.map((x) => x.properties.scientific_name), ["A"]);
});

test("同じ種の写真を前後に送れる", () => {
  const fs = [bird({ obs_id: 1, photo_url: "p1" }), bird({ obs_id: 2, photo_url: null }), bird({ obs_id: 3, photo_url: "p3" }), dragonfly({ obs_id: 4, photo_url: "p4" })];
  assert.deepEqual(photoSiblings(fs, fs[0].properties).map((p) => p.obs_id), [1, 3]);
});

test("表示状態を URL ハッシュにして戻せる", () => {
  const st = {
    filters: { ...EMPTY, class: "Aves", species: ["Turdus eunomus", "Emberiza cioides"], dateFrom: "2026-04-01" },
    view: { zoom: 16.25, lat: 43.0705, lng: 141.508, mode: "dot", basemap: "gsi-photo" },
  };
  const hash = encodeHash(st);
  assert.ok(hash.startsWith("#"));
  const back = decodeHash(hash);
  assert.deepEqual(back.filters, st.filters);
  assert.deepEqual(back.view, st.view);
});

test("空の状態は空のハッシュ、壊れたハッシュは無視", () => {
  assert.equal(encodeHash({ filters: EMPTY, view: {} }), "");
  const back = decodeHash("#map=abc&sp=&zzz=1");
  assert.deepEqual(back.filters, EMPTY);
  assert.deepEqual(back.view, {});
});

test("ギャラリー: 写真付きだけを新しい順・古い順に", () => {
  const fs = [bird({ obs_id: 1, photo_url: "a", observed_on: "2026-05-01" }), bird({ obs_id: 2, photo_url: null }),
    dragonfly({ obs_id: 3, photo_url: "c", observed_on: "2025-09-01" })];
  assert.deepEqual(galleryItems(fs, "new").map((p) => p.obs_id), [1, 3]);
  assert.deepEqual(galleryItems(fs, "old").map((p) => p.obs_id), [3, 1]);
});

test("ギャラリー: 月ごとに 4 月始まりでまとめる", () => {
  const items = [{ observed_on: "2026-01-10" }, { observed_on: "2026-04-02" }, { observed_on: "2025-04-20" }, { observed_on: null }];
  const g = groupByMonth(items);
  assert.deepEqual(g.map((x) => x.month), [4, 1, null]);
  assert.equal(g[0].items.length, 2);
});

test("図鑑: 種ごとのカード", () => {
  const fs = [
    bird({ obs_id: 1, photo_url: "a", observed_on: "2026-05-01" }),
    bird({ obs_id: 2, photo_url: "b", observed_on: "2024-06-03" }),
    bird({ obs_id: 3, photo_url: null, observed_on: "2025-05-09" }),
    dragonfly({ obs_id: 4, photo_url: null }),
  ];
  const cards = speciesCards(fs, "count");
  assert.equal(cards.length, 2);
  const c = cards[0];
  assert.equal(c.scientific_name, "Emberiza cioides");
  assert.equal(c.count, 3);
  assert.equal(c.first, "2024-06-03");
  assert.deepEqual(c.photos.map((p) => p.obs_id), [1, 2]);
  assert.equal(c.months[4], 2);
  assert.equal(c.months[5], 1);
  assert.equal(cards[1].photos.length, 0);
});

test("図鑑: 五十音順と分類順", () => {
  const fs = [bird(), dragonfly(), dragonfly()];
  assert.deepEqual(speciesCards(fs, "kana").map((c) => c.common_name), ["アキアカネ", "ホオジロ"]);
  assert.deepEqual(speciesCards(fs, "class").map((c) => c.class_scientific), ["Insecta", "Aves"]);
});

test("URL にギャラリーの画面を入れる", () => {
  const back = decodeHash(encodeHash({ filters: EMPTY, view: { page: "zukan" } }));
  assert.equal(back.view.page, "zukan");
});
