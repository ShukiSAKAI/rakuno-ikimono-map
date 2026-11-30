// 絞り込み・集計・ポップアップ表示用の純粋関数（DOM や地図に依存しない）

export const UNCLASSIFIED = "未分類";
export const FILTER_LEVELS = ["class", "order", "family", "genus", "species"];

const FIELD = {
  class: ["class_scientific", "class_common"],
  order: ["order_scientific", "order_common"],
  family: ["family_scientific", "family_common"],
  genus: ["genus_scientific", "genus_common"],
  species: ["scientific_name", "common_name"],
};

export function classKey(props) {
  return props.class_scientific ?? UNCLASSIFIED;
}

function valueAt(props, level) {
  if (level === "class") return classKey(props);
  return props[FIELD[level][0]] ?? UNCLASSIFIED;
}

function labelAt(props, level) {
  const [sci, common] = FIELD[level];
  const s = props[sci];
  if (s == null) return UNCLASSIFIED;
  const c = props[common];
  if (level === "species") return c ? `${c}（${s}）` : s;
  return c || s;
}

function matchesTaxa(props, filters, levels) {
  return levels.every((lv) => {
    const want = filters[lv];
    if (want == null) return true;
    // 種は複数選択（配列）。空配列は「指定なし」
    if (Array.isArray(want)) return want.length === 0 || want.includes(valueAt(props, lv));
    return valueAt(props, lv) === want;
  });
}

/** 種の選択を切り替える。選択が空になったら null */
export function toggleSpecies(selected, sci) {
  const cur = selected ?? [];
  const next = cur.includes(sci) ? cur.filter((s) => s !== sci) : [...cur, sci];
  return next.length ? next : null;
}

/** 有効な絞り込みの数（種は選択数で数える） */
export function activeFilterCount(filters) {
  return Object.values(filters).reduce((n, v) => n + (Array.isArray(v) ? v.length : v != null && v !== "" ? 1 : 0), 0);
}

function matchesDate(props, filters) {
  if (!filters.dateFrom && !filters.dateTo) return true;
  const d = props.observed_on;
  if (!d) return false;
  if (filters.dateFrom && d < filters.dateFrom) return false;
  if (filters.dateTo && d > filters.dateTo) return false;
  return true;
}

export function applyFilters(features, filters) {
  return features.filter((ft) => matchesTaxa(ft.properties, filters, FILTER_LEVELS) && matchesDate(ft.properties, filters));
}

export function optionsFor(features, level, filters) {
  const upper = FILTER_LEVELS.slice(0, FILTER_LEVELS.indexOf(level));
  const counts = new Map();
  for (const ft of features) {
    const p = ft.properties;
    if (!matchesTaxa(p, filters, upper) || !matchesDate(p, filters)) continue;
    const v = valueAt(p, level);
    const cur = counts.get(v) ?? { value: v, label: labelAt(p, level), count: 0 };
    cur.count += 1;
    counts.set(v, cur);
  }
  // 選択中の値が他の条件で候補から外れても、表示と絞り込みがずれないよう件数 0 で残す
  const selected = filters[level];
  if (selected != null && !Array.isArray(selected) && !counts.has(selected)) {
    const src = features.find((ft) => valueAt(ft.properties, level) === selected);
    counts.set(selected, { value: selected, label: src ? labelAt(src.properties, level) : selected, count: 0 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ja"));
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
      scientific_name: p.scientific_name, common_name: p.common_name ?? null, class_scientific: p.class_scientific ?? null, count: 0,
    };
    cur.count += 1;
    map.set(p.scientific_name, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.scientific_name.localeCompare(b.scientific_name));
}

export function countByClass(features) {
  const map = new Map();
  for (const ft of features) {
    const p = ft.properties;
    const key = classKey(p);
    const cur = map.get(key) ?? { key, label: p.class_common ?? p.class_scientific ?? UNCLASSIFIED, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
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
  ["科", "family_common"], ["観測日", "observed_on"], ["観測者", "user_login"], ["緯度", null], ["経度", null], ["URL", "observation_url"],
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
    return CSV_COLUMNS.map(([label, key]) => cell(key ? p[key] : label === "緯度" ? lat : lon)).join(",");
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
// 例: #class=Aves&sp=Turdus+eunomus|Emberiza+cioides&from=2026-04-01&map=16.25/43.0705/141.508&m=dot&bm=osm

const HASH_TAXA = ["class", "order", "family", "genus"];
const EMPTY_HASH_FILTERS = { class: null, order: null, family: null, genus: null, species: null, dateFrom: null, dateTo: null };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** st: { filters, view: { zoom, lat, lng, mode, basemap } } */
export function encodeHash({ filters, view = {} }) {
  const q = new URLSearchParams();
  for (const lv of HASH_TAXA) if (filters[lv] != null) q.set(lv, filters[lv]);
  if (filters.species?.length) q.set("sp", filters.species.join("|"));
  if (filters.dateFrom) q.set("from", filters.dateFrom);
  if (filters.dateTo) q.set("to", filters.dateTo);
  if (view.zoom != null && view.lat != null && view.lng != null) {
    q.set("map", `${+view.zoom.toFixed(2)}/${+view.lat.toFixed(5)}/${+view.lng.toFixed(5)}`);
  }
  if (view.mode) q.set("m", view.mode);
  if (view.basemap) q.set("bm", view.basemap);
  if (view.page && view.page !== "map") q.set("v", view.page);
  // 区切りの / と | は読みやすさのためエスケープしない（そのままでも正しく読み戻せる）
  const s = q.toString().replace(/%2F/gi, "/").replace(/%7C/gi, "|");
  return s ? `#${s}` : "";
}

/** 不正な値は捨てる。返り値の view には URL にあった項目だけが入る */
export function decodeHash(hash) {
  const q = new URLSearchParams(String(hash ?? "").replace(/^#/, ""));
  const filters = { ...EMPTY_HASH_FILTERS };
  for (const lv of HASH_TAXA) if (q.get(lv)) filters[lv] = q.get(lv);
  const sp = (q.get("sp") ?? "").split("|").filter(Boolean);
  if (sp.length) filters.species = sp;
  if (DATE_RE.test(q.get("from") ?? "")) filters.dateFrom = q.get("from");
  if (DATE_RE.test(q.get("to") ?? "")) filters.dateTo = q.get("to");
  const view = {};
  const [zoom, lat, lng] = (q.get("map") ?? "").split("/").map(Number);
  if ([zoom, lat, lng].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) Object.assign(view, { zoom, lat, lng });
  if (q.get("m")) view.mode = q.get("m");
  if (q.get("bm")) view.basemap = q.get("bm");
  if (q.get("v")) view.page = q.get("v");
  return { filters, view };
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
 * 種ごとのカード。sort: "class"（綱の観測数順→種の観測数順） | "count" | "kana"
 * months[0..11] は 1〜12 月の観測数、photos は新しい順
 */
export function speciesCards(features, sort = "class") {
  const map = new Map();
  const classCount = new Map();
  for (const { properties: p } of features) {
    if (!p.scientific_name) continue;
    const cls = classKey(p);
    classCount.set(cls, (classCount.get(cls) ?? 0) + 1);
    let c = map.get(p.scientific_name);
    if (!c) {
      c = {
        scientific_name: p.scientific_name, common_name: p.common_name ?? null, class_scientific: cls,
        class_common: p.class_common ?? p.class_scientific ?? UNCLASSIFIED, count: 0, first: null,
        months: Array(12).fill(0), photos: [],
      };
      map.set(p.scientific_name, c);
    }
    c.count += 1;
    if (p.observed_on) {
      if (!c.first || p.observed_on < c.first) c.first = p.observed_on;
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
  return cards.sort((a, b) => (classCount.get(b.class_scientific) - classCount.get(a.class_scientific))
    || a.class_scientific.localeCompare(b.class_scientific) || byCount(a, b));
}
