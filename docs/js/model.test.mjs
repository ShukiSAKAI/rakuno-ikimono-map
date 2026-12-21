import test from "node:test";
import assert from "node:assert/strict";
import {
  UNCLASSIFIED, EMPTY_FILTERS, classKey, kindKey, applyFilters, facetCounts, countByFiscalYear,
  speciesList, countByKind, popupModel, countByMonth, summaryStats, toCsv, toggleIn, toggleSpecies, activeFilterCount, thumbUrl, largeUrl,
  withinBounds, photoSiblings, encodeHash, decodeHash, galleryItems, groupByMonth, speciesCards, searchIndex, suggest, normalizeName,
  taxonList, groupCards,
} from "./model.js";
import { KINDS, gradeLabel } from "./kinds.js";

const f = (props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: props });
const EMPTY = EMPTY_FILTERS;

const bird = (extra = {}) => f({ class_scientific: "Aves", class_common: "鳥綱", order_scientific: "Passeriformes", order_common: "スズメ目",
  family_scientific: "Emberizidae", family_common: "ホオジロ科", genus_scientific: "Emberiza", genus_common: "ホオジロ属",
  scientific_name: "Emberiza cioides", common_name: "ホオジロ", observed_on: "2026-04-01", fiscal_year: 2026, quality_grade: "research", ...extra });
const dragonfly = (extra = {}) => f({ class_scientific: "Insecta", class_common: "昆虫綱", order_scientific: "Odonata", order_common: "トンボ目",
  family_scientific: "Libellulidae", genus_scientific: "Sympetrum", scientific_name: "Sympetrum frequens", common_name: "アキアカネ",
  observed_on: "2025-09-01", fiscal_year: 2025, quality_grade: "needs_id", ...extra });
const lizard = (extra = {}) => f({ class_scientific: "Reptilia", class_common: "爬虫綱", scientific_name: "Takydromus tachydromoides",
  common_name: "ニホンカナヘビ", observed_on: "2025-07-01", fiscal_year: 2025, quality_grade: "casual", ...extra });

test("年度別件数", () => {
  assert.deepEqual(
    countByFiscalYear([f({ fiscal_year: 2025 }), f({ fiscal_year: 2026 }), f({ fiscal_year: 2026 }), f({ fiscal_year: null })]),
    [{ year: 2025, count: 1 }, { year: 2026, count: 2 }],
  );
});

test("なかま: 表にない綱と分類なしは「その他」", () => {
  assert.equal(kindKey({ class_scientific: "Aves" }), "Aves");
  assert.equal(kindKey({ class_scientific: "Reptilia" }), "other");
  assert.equal(kindKey({ class_scientific: null }), "other");
  assert.equal(classKey({ class_scientific: null }), UNCLASSIFIED);
  assert.equal(KINDS.at(-1).key, "other");
});

test("なかまで絞り込む（複数選べる。その他も選べる）", () => {
  const fs = [bird(), dragonfly(), lizard(), f({ class_scientific: null })];
  assert.equal(applyFilters(fs, { ...EMPTY, class: ["Aves"] }).length, 1);
  assert.equal(applyFilters(fs, { ...EMPTY, class: ["Aves", "Insecta"] }).length, 2);
  assert.equal(applyFilters(fs, { ...EMPTY, class: ["other"] }).length, 2);
  assert.equal(applyFilters(fs, { ...EMPTY, class: [] }).length, 4);
});

test("目・科・属で絞り込む（検索から選ぶ。複数選べる）", () => {
  const fs = [bird(), dragonfly(), lizard()];
  assert.equal(applyFilters(fs, { ...EMPTY, family: ["Emberizidae"] }).length, 1);
  assert.equal(applyFilters(fs, { ...EMPTY, order: ["Passeriformes", "Odonata"] }).length, 2);
  assert.equal(applyFilters(fs, { ...EMPTY, genus: ["Sympetrum"] })[0].properties.common_name, "アキアカネ");
});

test("年度と品質グレードで絞り込む", () => {
  const fs = [bird(), dragonfly(), lizard()];
  assert.equal(applyFilters(fs, { ...EMPTY, year: 2025 }).length, 2);
  assert.equal(applyFilters(fs, { ...EMPTY, grade: "research" }).length, 1);
  assert.equal(applyFilters(fs, { ...EMPTY, grade: "needs_id", year: 2025 }).length, 1);
  assert.equal(applyFilters(fs, { ...EMPTY, grade: "casual", year: 2026 }).length, 0);
});

test("日付範囲は両端含み、observed_on null は除外", () => {
  const fs = [bird({ observed_on: "2026-04-01" }), bird({ observed_on: "2026-04-30" }), bird({ observed_on: "2026-05-01" }), bird({ observed_on: null })];
  assert.equal(applyFilters(fs, { ...EMPTY, dateFrom: "2026-04-01", dateTo: "2026-04-30" }).length, 2);
  assert.equal(applyFilters(fs, EMPTY).length, 4);
});

test("ボタンの件数は、その項目以外の条件で数える", () => {
  const fs = [bird(), bird({ quality_grade: "needs_id" }), dragonfly(), lizard()];
  const c = facetCounts(fs, { ...EMPTY, class: ["Aves"], grade: "research", year: 2026 });
  // なかま: 年度 2026・研究用 の中で数える（選んだなかま以外も数が出る）
  assert.equal(c.kinds.get("Aves"), 1);
  assert.equal(c.kinds.get("Insecta") ?? 0, 0);
  // 確かさ: 鳥・2026 の中で数える
  assert.equal(c.grades.get("research"), 1);
  assert.equal(c.grades.get("needs_id"), 1);
  // 年度: 鳥・研究用 の中で数える
  assert.equal(c.years.get(2026), 1);
});

test("種一覧の検索は和名・学名の部分一致", () => {
  const fs = [bird(), bird(), dragonfly()];
  assert.equal(speciesList(fs, "ホオジロ").length, 1);
  assert.equal(speciesList(fs, "emberiza")[0].count, 2);
  assert.equal(speciesList(fs, "").length, 2);
  assert.equal(speciesList(fs, "")[0].scientific_name, "Emberiza cioides");
  assert.equal(speciesList(fs, "")[0].kind, "Aves");
});

test("種で絞り込む（複数選択）", () => {
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: ["Sympetrum frequens"] }).length, 1);
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: ["Sympetrum frequens", "Emberiza cioides"] }).length, 2);
  assert.equal(applyFilters([bird(), dragonfly()], { ...EMPTY, species: [] }).length, 2);
});

test("選択を切り替える", () => {
  assert.deepEqual(toggleSpecies(null, "A"), ["A"]);
  assert.deepEqual(toggleSpecies(["A"], "B"), ["A", "B"]);
  assert.deepEqual(toggleSpecies(["A", "B"], "A"), ["B"]);
  assert.equal(toggleSpecies(["A"], "A"), null);
  assert.deepEqual(toggleIn(null, "Aves"), ["Aves"]);
});

test("有効な絞り込みの数", () => {
  assert.equal(activeFilterCount(EMPTY), 0);
  assert.equal(activeFilterCount({ ...EMPTY, class: ["Aves"], species: ["A", "B"], dateFrom: "2026-01-01", year: 2025, grade: "research" }), 6);
});

test("名前でさがす: ひらがなでもカタカナの和名に当たる", () => {
  assert.equal(normalizeName("ほおじろ"), normalizeName("ホオジロ"));
  const idx = searchIndex([bird(), bird(), dragonfly()]);
  const groups = Object.fromEntries(suggest(idx, "ほおじろ"));
  assert.equal(groups.species[0].key, "Emberiza cioides");
  assert.equal(groups.species[0].count, 2);
  assert.equal(groups.genus[0].key, "Emberiza");
  assert.equal(groups.family[0].key, "Emberizidae");
  assert.deepEqual(suggest(idx, "  "), []);
});

test("名前でさがす: 学名やなかまの名前でも当たる", () => {
  const idx = searchIndex([bird(), dragonfly()]);
  const groups = Object.fromEntries(suggest(idx, "odonata"));
  assert.equal(groups.order[0].jp, "トンボ目");
  const kinds = Object.fromEntries(suggest(idx, "昆虫"));
  assert.equal(kinds.kind[0].key, "Insecta");
  assert.equal(kinds.kind[0].count, 1);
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

test("CSV はダブルクォートをエスケープし BOM を付け、品質グレードも出す", () => {
  const csv = toCsv([bird({ common_name: 'ホオ"ジロ' })]);
  assert.ok(csv.startsWith("﻿和名,"));
  assert.ok(csv.includes('"ホオ""ジロ"'));
  assert.ok(csv.split("\n")[0].includes("品質グレード"));
  assert.ok(csv.includes("研究用"));
  assert.equal(csv.trim().split("\n").length, 2);
});

test("サムネイル URL", () => {
  assert.equal(thumbUrl("https://x/photos/1/medium.jpg"), "https://x/photos/1/square.jpg");
  assert.equal(thumbUrl(null), null);
});

test("グラフ用のなかま別件数", () => {
  assert.deepEqual(countByKind([bird(), dragonfly(), dragonfly(), lizard(), f({ class_scientific: null })]).map((r) => [r.key, r.label, r.count]), [
    ["Insecta", "昆虫", 2],
    ["other", "その他", 2],
    ["Aves", "鳥", 1],
  ]);
});

test("popup: ライセンスなし写真は出さない", () => {
  assert.equal(popupModel({ photo_url: null, photo_license: null, user_login: "a" }).photo, null);
});

test("popup: クレジット・ぼかし・品質グレード", () => {
  const m = popupModel({ photo_url: "u", photo_license: "cc-by-nc", user_login: "tester", obscured: true, quality_grade: "needs_id",
    common_name: "ホオジロ", scientific_name: "Emberiza cioides", observed_on: "2026-05-10", observation_url: "L" });
  assert.equal(m.photo.credit, "写真: tester (CC BY-NC)");
  assert.equal(m.photo.url, "u");
  assert.equal(m.obscured, true);
  assert.equal(m.title, "ホオジロ");
  assert.equal(m.subtitle, "Emberiza cioides");
  assert.equal(m.link, "L");
  assert.deepEqual(m.grade, { key: "needs_id", label: "要同定", research: false });
  assert.equal(m.user, "tester");
});

test("popup: cc0 と和名なし", () => {
  const m = popupModel({ photo_url: "u", photo_license: "cc0", user_login: "x", scientific_name: "Foo bar", common_name: null, quality_grade: "research" });
  assert.equal(m.photo.credit, "写真: x (CC0)");
  assert.equal(m.title, "Foo bar");
  assert.equal(m.grade.research, true);
  assert.equal(gradeLabel(undefined), "不明");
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
    filters: { ...EMPTY, class: ["Aves", "other"], family: ["Paridae"], species: ["Turdus eunomus", "Emberiza cioides"], year: 2025, grade: "research", dateFrom: "2026-04-01" },
    view: { zoom: 16.25, lat: 43.0705, lng: 141.508, basemap: "gsi-photo" },
  };
  const hash = encodeHash(st);
  assert.ok(hash.startsWith("#"));
  const back = decodeHash(hash);
  assert.deepEqual(back.filters, st.filters);
  assert.deepEqual(back.view, st.view);
});

test("以前の共有リンク（綱 1 つ・マーカー表示）も読める", () => {
  const back = decodeHash("#class=Aves&m=dot&bm=osm");
  assert.deepEqual(back.filters.class, ["Aves"]);
  assert.deepEqual(back.view, { basemap: "osm" });
  // 今は「その他」にまとめている綱は、その他として読む
  assert.deepEqual(decodeHash("#class=Reptilia").filters.class, ["other"]);
});

test("空の状態は空のハッシュ、壊れたハッシュは無視", () => {
  assert.equal(encodeHash({ filters: EMPTY, view: {} }), "");
  const back = decodeHash("#map=abc&sp=&zzz=1&fy=x&grade=best");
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
    bird({ obs_id: 2, photo_url: "b", observed_on: "2024-06-03", quality_grade: "needs_id" }),
    bird({ obs_id: 3, photo_url: null, observed_on: "2025-05-09" }),
    dragonfly({ obs_id: 4, photo_url: null }),
  ];
  const cards = speciesCards(fs, "count");
  assert.equal(cards.length, 2);
  const c = cards[0];
  assert.equal(c.scientific_name, "Emberiza cioides");
  assert.equal(c.count, 3);
  assert.equal(c.research, 2);
  assert.equal(c.first, "2024-06-03");
  assert.equal(c.last, "2026-05-01");
  assert.equal(c.kind, "Aves");
  assert.deepEqual(c.photos.map((p) => p.obs_id), [1, 2]);
  assert.equal(c.months[4], 2);
  assert.equal(c.months[5], 1);
  assert.equal(cards[1].photos.length, 0);
});

test("図鑑: 五十音順と分類順（なかまの記録が多い順）", () => {
  const fs = [bird(), dragonfly(), dragonfly(), lizard()];
  assert.deepEqual(speciesCards(fs, "kana").map((c) => c.common_name), ["アキアカネ", "ニホンカナヘビ", "ホオジロ"]);
  assert.deepEqual(speciesCards(fs, "class").map((c) => c.kind), ["Insecta", "Aves", "other"]);
});

test("URL にギャラリーの画面を入れる", () => {
  const back = decodeHash(encodeHash({ filters: EMPTY, view: { page: "zukan" } }));
  assert.equal(back.view.page, "zukan");
});

test("分類の一覧: すべての目と、目の中の科をたどれる", () => {
  const tit = (extra = {}) => bird({ family_scientific: "Paridae", family_common: "シジュウカラ科", genus_scientific: "Parus", genus_common: "シジュウカラ属",
    scientific_name: "Parus minor", common_name: "シジュウカラ", ...extra });
  const fs = [bird(), bird(), tit(), dragonfly(), lizard()];
  const orders = taxonList(fs, "order");
  assert.deepEqual(orders.map((e) => [e.key, e.count, e.species, e.children]), [
    ["Passeriformes", 3, 2, 2], ["Odonata", 1, 1, 1], ["未分類", 1, 1, 1],
  ]);
  assert.equal(orders[0].jp, "スズメ目");
  const families = taxonList(fs, "family", { level: "order", key: "Passeriformes" });
  assert.deepEqual(families.map((e) => [e.key, e.jp, e.count]), [["Emberizidae", "ホオジロ科", 2], ["Paridae", "シジュウカラ科", 1]]);
  const species = taxonList(fs, "species", { level: "family", key: "Paridae" });
  assert.deepEqual(species.map((e) => [e.key, e.jp, e.children]), [["Parus minor", "シジュウカラ", 0]]);
});

test("図鑑を目・科などでまとめる（記録の多いまとまりから）", () => {
  const cards = speciesCards([bird(), bird(), dragonfly(), dragonfly({ scientific_name: "Sympetrum darwinianum", common_name: "ナツアカネ" }), lizard()], "count");
  const byOrder = groupCards(cards, "order");
  assert.deepEqual(byOrder.map((g) => [g.key, g.jp, g.cards.length, g.count]), [
    ["Passeriformes", "スズメ目", 1, 2], ["Odonata", "トンボ目", 2, 2], ["未分類", null, 1, 1],
  ]);
  assert.deepEqual(groupCards(cards, "kind").map((g) => g.key), ["Insecta", "Aves", "other"]);
  assert.deepEqual(groupCards(speciesCards([bird(), dragonfly(), lizard()], "kana"), "kana").map((g) => g.key), ["ア", "ニ", "ホ"]);
});
