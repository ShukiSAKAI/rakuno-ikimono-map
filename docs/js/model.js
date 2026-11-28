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
  return levels.every((lv) => filters[lv] == null || valueAt(props, lv) === filters[lv]);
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
  if (selected != null && !counts.has(selected)) {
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
