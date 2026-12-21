// 絞り込み・集計・検索・ポップアップ表示用の純粋関数（DOM や地図に依存しない）
import { KINDS, KIND_KEYS, OTHER, kindKey, kindOf, GRADES, gradeLabel } from "./kinds.js";

export { kindKey };
export const UNCLASSIFIED = "未分類";

/**
 * 絞り込みの条件。
 *   class … なかまのキー（kinds.js の KINDS。"other" はその他）の配列
 *   order / family / genus / species … 学名の配列（名前の検索や種の一覧から選ぶ）
 *   year … 年度（数）、grade … 品質グレード（research / needs_id / casual）
 *   dateFrom / dateTo … 観測日の範囲（YYYY-MM-DD、両端を含む）
 * どれも null は「指定なし」。
 */
export const EMPTY_FILTERS = Object.freeze({
  class: null, order: null, family: null, genus: null, species: null, year: null, grade: null, dateFrom: null, dateTo: null,
});
const TAXA = ["class", "order", "family", "genus", "species"];
const FIELD = { order: "order_scientific", family: "family_scientific", genus: "genus_scientific", species: "scientific_name" };

export function classKey(props) {
  return props.class_scientific ?? UNCLASSIFIED;
}

function valueAt(props, level) {
  return level === "class" ? kindKey(props) : props[FIELD[level]] ?? UNCLASSIFIED;
}

const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

function matches(props, filters, skip) {
  for (const lv of TAXA) {
    if (lv === skip) continue;
    const want = asList(filters[lv]);
    if (want.length && !want.includes(valueAt(props, lv))) return false;
  }
  if (skip !== "year" && filters.year != null && props.fiscal_year !== filters.year) return false;
  if (skip !== "grade" && filters.grade != null && props.quality_grade !== filters.grade) return false;
  if (filters.dateFrom || filters.dateTo) {
    const d = props.observed_on;
    if (!d) return false;
    if (filters.dateFrom && d < filters.dateFrom) return false;
    if (filters.dateTo && d > filters.dateTo) return false;
  }
  return true;
}

/** 配列の中の値を入れたり外したりする。空になったら null */
export function toggleIn(list, value) {
  const cur = list ?? [];
  const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  return next.length ? next : null;
}
export const toggleSpecies = toggleIn;

/** 有効な絞り込みの数（配列は選んだ数で数える） */
export function activeFilterCount(filters) {
  return Object.values(filters).reduce((n, v) => n + (Array.isArray(v) ? v.length : v != null && v !== "" ? 1 : 0), 0);
}

export function applyFilters(features, filters) {
  return features.filter((ft) => matches(ft.properties, filters));
}

/**
 * 絞り込みボタンに添える件数。それぞれ「その項目以外の条件」で数える
 * （例: なかまのボタンは、年度・確かさなどで絞った中での各なかまの件数）
 */
export function facetCounts(features, filters) {
  const kinds = new Map();
  const years = new Map();
  const grades = new Map();
  const add = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const { properties: p } of features) {
    if (matches(p, filters, "class")) add(kinds, kindKey(p));
    if (p.fiscal_year != null && matches(p, filters, "year")) add(years, p.fiscal_year);
    if (matches(p, filters, "grade")) add(grades, p.quality_grade);
  }
  return { kinds, years, grades };
}

export function countByFiscalYear(features) {
  const counts = new Map();
  for (const ft of features) {
    const y = ft.properties.fiscal_year;
    if (y == null) continue;
    counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ year, count }));
}

export function speciesList(features, query) {
  const q = (query ?? "").trim().toLowerCase();
  const map = new Map();
  for (const ft of features) {
    const p = ft.properties;
    if (!p.scientific_name) continue;
    if (q && !(p.scientific_name.toLowerCase().includes(q) || (p.common_name ?? "").toLowerCase().includes(q))) continue;
    const cur = map.get(p.scientific_name) ?? {
      scientific_name: p.scientific_name, common_name: p.common_name ?? null, class_scientific: p.class_scientific ?? null, kind: kindKey(p), count: 0,
    };
    cur.count += 1;
    map.set(p.scientific_name, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.scientific_name.localeCompare(b.scientific_name));
}

const kindOrder = (key) => KIND_KEYS.indexOf(key);

/** なかまごとの件数（多い順。同数なら KINDS の並び） */
export function countByKind(features) {
  const counts = new Map();
  for (const { properties: p } of features) counts.set(kindKey(p), (counts.get(kindKey(p)) ?? 0) + 1);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: kindOf(key).label, color: kindOf(key).color, count }))
    .sort((x, y) => y.count - x.count || kindOrder(x.key) - kindOrder(y.key));
}

export function licenseLabel(code) {
  if (!code) return null;
  const c = code.toLowerCase();
  return c.startsWith("cc-") ? `CC ${c.slice(3).toUpperCase()}` : c.toUpperCase();
}

export function popupModel(props) {
  const photo = props.photo_url && props.photo_license
    ? { url: props.photo_url, credit: `写真: ${props.user_login ?? "不明"} (${licenseLabel(props.photo_license)})` }
    : null;
  return {
    title: props.common_name || props.scientific_name || UNCLASSIFIED,
    subtitle: props.common_name ? (props.scientific_name ?? "") : "",
    date: props.observed_on ?? "日付不明",
    photo,
    obscured: Boolean(props.obscured),
    link: props.observation_url ?? null,
    user: props.user_login ?? null,
    grade: { key: props.quality_grade ?? null, label: gradeLabel(props.quality_grade), research: props.quality_grade === "research" },
  };
}

/** 観測月（1〜12）ごとの件数。季節性を見るため年はまとめる */
export function countByMonth(features) {
  const counts = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0 }));
  for (const ft of features) {
    const d = ft.properties.observed_on;
    const m = d ? Number(d.slice(5, 7)) : NaN;
    if (m >= 1 && m <= 12) counts[m - 1].count += 1;
  }
  return counts;
}

export function summaryStats(features) {
  const species = new Set();
  const observers = new Set();
  for (const { properties: p } of features) {
    if (p.scientific_name) species.add(p.scientific_name);
    if (p.user_login) observers.add(p.user_login);
  }
  return { observations: features.length, species: species.size, observers: observers.size };
}

const CSV_COLUMNS = [
  ["和名", "common_name"], ["学名", "scientific_name"], ["綱", "class_common"], ["目", "order_common"],
  ["科", "family_common"], ["観測日", "observed_on"], ["品質グレード", "quality_grade"], ["観測者", "user_login"], ["緯度", null], ["経度", null],
  ["URL", "observation_url"],
];

/** Excel で文字化けしないよう BOM 付き CSV */
export function toCsv(features) {
  const cell = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = features.map((ft) => {
    const p = ft.properties;
    const [lon, lat] = ft.geometry?.coordinates ?? [];
    const value = (label, key) => (key === "quality_grade" ? gradeLabel(p[key]) : key ? p[key] : label === "緯度" ? lat : lon);
    return CSV_COLUMNS.map(([label, key]) => cell(value(label, key))).join(",");
  });
  return "﻿" + [CSV_COLUMNS.map(([l]) => l).join(","), ...rows].join("\n") + "\n";
}

/** iNaturalist の写真 URL を小さいサムネイル（75px 正方形）に */
export function thumbUrl(url) {
  return url ? url.replace(/\/(medium|large|original|small)\./, "/square.") : null;
}

/** 拡大表示用（長辺 1024px） */
export function largeUrl(url) {
  return url ? url.replace(/\/(medium|square|original|small)\./, "/large.") : null;
}

/** bounds: { west, south, east, north } の範囲内にある観測 */
export function withinBounds(features, { west, south, east, north }) {
  return features.filter(({ geometry: { coordinates: [x, y] } }) => x >= west && x <= east && y >= south && y <= north);
}

/** 拡大表示で前後に送る、同じ種の写真付き観測 */
export function photoSiblings(features, props) {
  return features.map((ft) => ft.properties).filter((p) => p.photo_url && p.scientific_name === props.scientific_name);
}

// ---- URL での共有 ---------------------------------------------------------
// 例: #class=Aves|Insecta&family=Paridae&sp=Turdus+eunomus&fy=2025&grade=research&map=16.25/43.0705/141.508&bm=nordic

const HASH_TAXA = ["class", "order", "family", "genus"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GRADE_KEYS = GRADES.map((g) => g.key);

/** st: { filters, view: { zoom, lat, lng, basemap, page } } */
export function encodeHash({ filters, view = {} }) {
  const q = new URLSearchParams();
  for (const lv of HASH_TAXA) if (asList(filters[lv]).length) q.set(lv, asList(filters[lv]).join("|"));
  if (filters.species?.length) q.set("sp", filters.species.join("|"));
  if (filters.year != null) q.set("fy", String(filters.year));
  if (filters.grade) q.set("grade", filters.grade);
  if (filters.dateFrom) q.set("from", filters.dateFrom);
  if (filters.dateTo) q.set("to", filters.dateTo);
  if (view.zoom != null && view.lat != null && view.lng != null) {
    q.set("map", `${+view.zoom.toFixed(2)}/${+view.lat.toFixed(5)}/${+view.lng.toFixed(5)}`);
  }
  if (view.basemap) q.set("bm", view.basemap);
  if (view.page && view.page !== "map") q.set("v", view.page);
  // 区切りの / と | は読みやすさのためエスケープしない（そのままでも正しく読み戻せる）
  const s = q.toString().replace(/%2F/gi, "/").replace(/%7C/gi, "|");
  return s ? `#${s}` : "";
}

/** 不正な値は捨てる。返り値の view には URL にあった項目だけが入る */
export function decodeHash(hash) {
  const q = new URLSearchParams(String(hash ?? "").replace(/^#/, ""));
  const filters = { ...EMPTY_FILTERS };
  const list = (key) => (q.get(key) ?? "").split("|").filter(Boolean);
  for (const lv of HASH_TAXA) {
    let v = list(lv);
    // 以前のリンクの綱（今は「その他」にまとめているもの）は、その他として読む
    if (lv === "class") v = [...new Set(v.map((c) => (KIND_KEYS.includes(c) ? c : OTHER)))];
    if (v.length) filters[lv] = v;
  }
  if (list("sp").length) filters.species = list("sp");
  if (/^\d{4}$/.test(q.get("fy") ?? "")) filters.year = Number(q.get("fy"));
  if (GRADE_KEYS.includes(q.get("grade"))) filters.grade = q.get("grade");
  if (DATE_RE.test(q.get("from") ?? "")) filters.dateFrom = q.get("from");
  if (DATE_RE.test(q.get("to") ?? "")) filters.dateTo = q.get("to");
  const view = {};
  const [zoom, lat, lng] = (q.get("map") ?? "").split("/").map(Number);
  if ([zoom, lat, lng].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) Object.assign(view, { zoom, lat, lng });
  if (q.get("bm")) view.basemap = q.get("bm");
  if (q.get("v")) view.page = q.get("v");
  return { filters, view };
}

// ---- 名前でさがす -----------------------------------------------------------

/** ひらがなで打ってもカタカナの和名に当たるよう、全角半角・大小・かなをそろえる */
export function normalizeName(s) {
  return String(s ?? "").normalize("NFKC").toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

export const SEARCH_LEVELS = ["kind", "species", "genus", "family", "order"];

/** 検索の索引: 種・属・科・目・なかま。{ level, key, jp, sci, kind, count } */
export function searchIndex(features) {
  const map = new Map();
  const add = (level, key, jp, sci, kind) => {
    const id = `${level}|${key}`;
    const e = map.get(id) ?? { level, key, jp: jp ?? null, sci, kind, count: 0 };
    if (!e.jp && jp) e.jp = jp;
    e.count += 1;
    map.set(id, e);
  };
  const kindCount = new Map();
  for (const { properties: p } of features) {
    const k = kindKey(p);
    kindCount.set(k, (kindCount.get(k) ?? 0) + 1);
    if (p.scientific_name) add("species", p.scientific_name, p.common_name, p.scientific_name, k);
    for (const lv of ["genus", "family", "order"]) if (p[`${lv}_scientific`]) add(lv, p[`${lv}_scientific`], p[`${lv}_common`], p[`${lv}_scientific`], k);
  }
  const list = [...map.values()];
  for (const k of KINDS) list.push({ level: "kind", key: k.key, jp: k.label, sci: k.key === OTHER ? "" : k.key, kind: k.key, count: kindCount.get(k.key) ?? 0 });
  return list.map((e) => ({ ...e, _jp: normalizeName(e.jp), _sci: normalizeName(e.sci) }));
}

/** 候補を段ごとにまとめて返す: [[level, entries], ...]。和名の頭が当たるもの、記録の多いものを先に */
export function suggest(index, query, { perLevel = { species: 6 }, otherLevels = 3 } = {}) {
  const n = normalizeName(query.trim());
  if (!n) return [];
  const hits = index.filter((e) => e._jp.includes(n) || e._sci.includes(n))
    .sort((a, b) => (b._jp.startsWith(n) - a._jp.startsWith(n)) || b.count - a.count);
  return SEARCH_LEVELS
    .map((lv) => [lv, hits.filter((e) => e.level === lv).slice(0, perLevel[lv] ?? otherLevels)])
    .filter(([, a]) => a.length);
}

// ---- ギャラリー / 図鑑 ------------------------------------------------------

const byDate = (a, b) => (a.observed_on ?? "").localeCompare(b.observed_on ?? "");

/** 写真付きの観測（props）。sort: "new" | "old" | "month"（month は新しい順で返し、groupByMonth でまとめる） */
export function galleryItems(features, sort = "new") {
  const items = features.map((ft) => ft.properties).filter((p) => p.photo_url);
  items.sort(byDate);
  return sort === "old" ? items : items.reverse();
}

/** 観測月ごとにまとめる。年度に合わせて 4 月始まり、日付なしは最後 */
export function groupByMonth(items) {
  const order = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, null];
  const groups = new Map(order.map((m) => [m, []]));
  for (const p of items) {
    const m = p.observed_on ? Number(p.observed_on.slice(5, 7)) : null;
    groups.get(groups.has(m) ? m : null).push(p);
  }
  return order.filter((m) => groups.get(m).length).map((m) => ({ month: m, items: groups.get(m) }));
}

/**
 * 種ごとのカード。sort: "class"（なかまの記録の多い順→種の記録の多い順） | "count" | "kana"
 * months[0..11] は 1〜12 月の観測数、photos は新しい順、research は研究用の件数
 */
export function speciesCards(features, sort = "class") {
  const map = new Map();
  const kindCount = new Map();
  for (const { properties: p } of features) {
    if (!p.scientific_name) continue;
    const kind = kindKey(p);
    kindCount.set(kind, (kindCount.get(kind) ?? 0) + 1);
    let c = map.get(p.scientific_name);
    if (!c) {
      c = {
        scientific_name: p.scientific_name, common_name: p.common_name ?? null, class_scientific: classKey(p), kind,
        count: 0, research: 0, first: null, last: null, months: Array(12).fill(0), photos: [],
        taxa: Object.fromEntries(["order", "family", "genus"].map((lv) => [lv, { key: valueAt(p, lv), jp: p[`${lv}_common`] ?? null }])),
      };
      map.set(p.scientific_name, c);
    }
    c.count += 1;
    if (p.quality_grade === "research") c.research += 1;
    if (p.observed_on) {
      if (!c.first || p.observed_on < c.first) c.first = p.observed_on;
      if (!c.last || p.observed_on > c.last) c.last = p.observed_on;
      const m = Number(p.observed_on.slice(5, 7));
      if (m >= 1 && m <= 12) c.months[m - 1] += 1;
    }
    if (p.photo_url) c.photos.push(p);
  }
  const cards = [...map.values()];
  for (const c of cards) c.photos.sort(byDate).reverse();
  const name = (c) => c.common_name || c.scientific_name;
  const byCount = (a, b) => b.count - a.count || name(a).localeCompare(name(b), "ja");
  if (sort === "kana") return cards.sort((a, b) => name(a).localeCompare(name(b), "ja"));
  if (sort === "count") return cards.sort(byCount);
  return cards.sort((a, b) => (kindCount.get(b.kind) - kindCount.get(a.kind)) || kindOrder(a.kind) - kindOrder(b.kind) || byCount(a, b));
}

// ---- 分類をたどる・まとめる ---------------------------------------------------

/** 一覧でたどる分類の段（上から） */
export const BROWSE_LEVELS = ["order", "family", "genus", "species"];
export const LEVEL_NAME = { kind: "なかま", order: "目", family: "科", genus: "属", species: "種" };
const COMMON = { order: "order_common", family: "family_common", genus: "genus_common", species: "common_name" };

export function childLevel(level) {
  return BROWSE_LEVELS[BROWSE_LEVELS.indexOf(level) + 1] ?? null;
}

const nameJa = (e) => e.jp || e.sci || e.key;
const unclassifiedLast = (a, b) => (a.key === UNCLASSIFIED) - (b.key === UNCLASSIFIED);

/**
 * 分類の一覧。level（目・科・属・種）ごとに、記録数・種数・すぐ下の分類の数を返す。
 * parent: { level, key } を渡すと、その分類の中だけ（例: スズメ目の中の科）。
 * 記録の多い順。分類が不明なもの（未分類）は最後
 */
export function taxonList(features, level, parent = null) {
  const next = childLevel(level);
  const map = new Map();
  for (const { properties: p } of features) {
    if (parent && valueAt(p, parent.level) !== parent.key) continue;
    const key = valueAt(p, level);
    let e = map.get(key);
    if (!e) {
      e = { level, key, sci: key === UNCLASSIFIED ? null : key, jp: null, kind: kindKey(p), count: 0, sp: new Set(), ch: new Set() };
      map.set(key, e);
    }
    if (!e.jp && p[COMMON[level]] && key !== UNCLASSIFIED) e.jp = p[COMMON[level]];
    e.count += 1;
    if (p.scientific_name) e.sp.add(p.scientific_name);
    if (next) e.ch.add(valueAt(p, next));
  }
  return [...map.values()]
    .map(({ sp, ch, ...e }) => ({ ...e, species: sp.size, children: ch.size }))
    .sort((a, b) => unclassifiedLast(a, b) || b.count - a.count || nameJa(a).localeCompare(nameJa(b), "ja"));
}

/** 五十音の頭文字（和名がなければ学名の頭文字） */
function initialOf(c) {
  const ch = normalizeName(c.common_name || c.scientific_name || "?").charAt(0);
  return /[a-z]/.test(ch) ? ch.toUpperCase() : ch;
}

/**
 * 図鑑のカードをまとめる。level: "kind" | "order" | "family" | "genus" | "kana"
 * kana は頭文字ごと（カードの並びのまま）。それ以外は記録の多いまとまりから。
 * 返り値: [{ key, jp, sci, kind, count（記録数）, cards }]
 */
export function groupCards(cards, level) {
  const groups = new Map();
  for (const c of cards) {
    let key; let jp; let kind = c.kind;
    if (level === "kana") { key = initialOf(c); jp = key; }
    else if (level === "kind") { key = c.kind; jp = kindOf(key).label; }
    else { key = c.taxa[level].key; jp = c.taxa[level].jp; }
    let g = groups.get(key);
    if (!g) { g = { key, jp, sci: level === "kana" || level === "kind" || key === UNCLASSIFIED ? null : key, kind, count: 0, cards: [] }; groups.set(key, g); }
    g.count += c.count;
    g.cards.push(c);
  }
  const list = [...groups.values()];
  if (level === "kana") return list;
  return list.sort((a, b) => unclassifiedLast(a, b) || b.count - a.count
    || (level === "kind" ? kindOrder(a.key) - kindOrder(b.key) : nameJa(a).localeCompare(nameJa(b), "ja")));
}
