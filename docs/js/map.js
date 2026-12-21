// 地図: 絵本の背景地図・画像タイルの背景・建物の名前・観測地点（まとまりの丸と点）・ポップアップ
/* global maplibregl */
import { popupModel } from "./model.js";
import { KINDS, OTHER, kindKey, kindOf } from "./kinds.js";
import { MAP_SETTINGS } from "./map-settings.js";

export function colorFor(key) {
  return kindOf(key).color;
}

// ---- 背景 ------------------------------------------------------------------

const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
// 絵本の背景と建物の名前は OpenFreeMap のベクトルタイル（OpenStreetMap のデータ。登録不要・無料）
const OM_SOURCE = {
  type: "vector", url: "https://tiles.openfreemap.org/planet",
  attribution: `<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ${OSM_ATTR}`,
};
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

/** 画像タイルの背景（以前から使っていたもの）。id は以前の共有リンクと同じ */
const RASTERS = {
  "gsi-photo": { tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"], maxzoom: 18, attribution: GSI_ATTR },
  osm: { tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], maxzoom: 19, attribution: OSM_ATTR },
  "gsi-pale": { tiles: ["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"], maxzoom: 18, attribution: GSI_ATTR },
  "gsi-std": { tiles: ["https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png"], maxzoom: 18, attribution: GSI_ATTR },
};

/** 「背景・表示」メニューに並べる背景。thumb はキャンパス付近（z15）のタイル */
export const BASEMAPS = [
  { id: "nordic", label: "北欧の絵本", swatch: "linear-gradient(135deg,#BBD3A2 50%,#F3CDC2 50%)" },
  { id: "soft", label: "やわらか水彩", swatch: "linear-gradient(135deg,#DDEBCB 50%,#CFE6F2 50%)" },
  { id: "gsi-photo", label: "航空写真", thumb: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/15/29264/12036.jpg" },
  { id: "osm", label: "OSM", thumb: "https://tile.openstreetmap.org/15/29264/12036.png" },
  { id: "gsi-pale", label: "地理院 淡色", thumb: "https://cyberjapandata.gsi.go.jp/xyz/pale/15/29264/12036.png" },
  { id: "gsi-std", label: "地理院 標準", thumb: "https://cyberjapandata.gsi.go.jp/xyz/std/15/29264/12036.png" },
];
export const DEFAULT_BASEMAP = "nordic";
export const isBasemap = (id) => BASEMAPS.some((b) => b.id === id);
/** 写真の上では点を濃く・太く描く */
const STRONG_DOTS = new Set(["gsi-photo"]);

const THEMES = {
  // 北欧の絵本: 紙の地肌、色ちがいの家、3 種類の木、草地の小花、池の岸線
  nordic: {
    paper: "#F4EFE3", grain: "#E6DDCA", resid: "#EFE7D5", campus: "#F7EDCF", campusEdge: "#D9BE84",
    farm: "#E3E8C2", furrow: "#CFD8A6", meadow: "#DCE8C3", scrub: "#CFE0B4", wood: "#BBD3A2", woodEdge: "#93B47E", pitch: "#CFE3B4",
    water: "#AFCFE0", shore: "#86B2CB", wave: "rgba(255,255,255,.85)", waterLine: "#9CC3DA",
    houses: ["#F3CDC2", "#F5DFA8", "#D5E3EC", "#F6EBD3", "#DDE7CF"], houseLine: "#A8957A", houseShadow: "rgba(95,75,40,.28)",
    road: "#FFFDF6", roadCase: "#D3C5A8", major: "#FFFDF6", majorCase: "#D4B57B", path: "#B39B74", text: "#6F6250",
    trees: { round: ["#9CC584", "#83B46C"], spruce: "#5F9070", birch: "#C9E0A6", trunk: "#A9855C" },
  },
  // やわらか水彩: 淡い色だけの、静かな背景
  soft: {
    paper: "#FBF7EC", resid: "#F5EFE0", campus: "#FFF5D9", farm: "#E4EFD2", furrow: "rgba(255,255,255,.75)", meadow: "#DCEBC8", scrub: "#DCEBC8", wood: "#CDE3B6",
    pitch: "#DCEBC8", water: "#CFE6F2", wave: "rgba(255,255,255,.9)", waterLine: "#A9D1E8",
    houses: ["#F2E4C9"], houseLine: "#DCC7A2", road: "#FFFFFF", roadCase: "#E8DFCB", major: "#FFF9E8", majorCase: "#E9D3A3", path: "#C9B48C", text: "#7E735E",
    trees: { round: ["#A9CF8E", "#8FBF74"], trunk: "#C7A57A" },
  },
};

// ---- 模様（地図が求めたときに canvas で描く） ----------------------------------

function canvas(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext("2d");
  g.scale(2, 2);
  draw(g);
  return g.getImageData(0, 0, c.width, c.height);
}
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const roundTree = (g, t, x, y, s) => {
  g.fillStyle = t.trunk; g.fillRect(x - 0.8 * s, y + 1.5 * s, 1.6 * s, 3.2 * s);
  g.fillStyle = t.round[1]; g.beginPath(); g.arc(x + 0.5, y + 0.5, 3.4 * s, 0, 7); g.fill();
  g.fillStyle = t.round[0]; g.beginPath(); g.arc(x - 0.4, y - 0.4, 2.7 * s, 0, 7); g.fill();
};
const spruce = (g, t, x, y, s) => {
  g.fillStyle = t.trunk; g.fillRect(x - 0.7 * s, y + 3 * s, 1.4 * s, 2 * s);
  g.fillStyle = t.spruce;
  for (const [w, top] of [[3.6, -1], [3, -3.4], [2.2, -5.6]]) {
    g.beginPath(); g.moveTo(x, y + top * s - 2.4 * s); g.lineTo(x + w * s, y + (top + 3.8) * s); g.lineTo(x - w * s, y + (top + 3.8) * s); g.fill();
  }
};
const birch = (g, t, x, y, s) => {
  g.fillStyle = "#FFFFFF"; g.fillRect(x - 0.9 * s, y - 1 * s, 1.8 * s, 6.5 * s);
  g.fillStyle = "#4A4A4A"; g.fillRect(x - 0.9 * s, y + 1 * s, 1 * s, 0.5 * s); g.fillRect(x, y + 3 * s, 0.9 * s, 0.5 * s);
  g.fillStyle = t.birch; g.beginPath(); g.ellipse(x, y - 2.6 * s, 2.8 * s, 3.6 * s, 0, 0, 7); g.fill();
};
const PATTERNS = {
  paper: (t) => canvas(64, 64, (g) => {
    g.fillStyle = t.paper; g.fillRect(0, 0, 64, 64);
    const r = rng(7);
    for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.7 ? `${t.grain}88` : "#FFFFFF99"; g.fillRect(r() * 64, r() * 64, 0.6 + r() * 0.9, 0.6 + r() * 0.9); }
  }),
  forest: (t) => canvas(t.trees.spruce ? 46 : 28, t.trees.spruce ? 46 : 28, (g) => {
    if (!t.trees.spruce) { roundTree(g, t.trees, 7, 8, 1); roundTree(g, t.trees, 21, 21, 1.05); return; }
    roundTree(g, t.trees, 9, 10, 1.1); spruce(g, t.trees, 32, 12, 1.05); birch(g, t.trees, 22, 33, 1); spruce(g, t.trees, 6, 36, 0.9); roundTree(g, t.trees, 39, 36, 0.95);
  }),
  furrow: (t) => canvas(12, 12, (g) => { g.strokeStyle = t.furrow; g.lineWidth = 1.3; g.lineCap = "round"; g.beginPath(); g.moveTo(1, 11); g.lineTo(11, 1); g.stroke(); }),
  wave: (t) => canvas(26, 16, (g) => {
    g.strokeStyle = t.wave; g.lineWidth = 1.3; g.lineCap = "round";
    g.beginPath(); g.moveTo(4, 9); g.quadraticCurveTo(7, 5, 10, 9); g.quadraticCurveTo(13, 13, 16, 9); g.stroke();
  }),
  // 草地: 小さな花と草むら
  flower: (t) => canvas(30, 30, (g) => {
    const tuft = (x, y) => {
      g.strokeStyle = `${t.trees.spruce ? "#8DB477" : t.trees.round[1]}AA`; g.lineWidth = 1; g.lineCap = "round";
      g.beginPath(); g.moveTo(x - 1.5, y); g.lineTo(x - 2.2, y - 3); g.moveTo(x, y); g.lineTo(x, y - 3.6); g.moveTo(x + 1.5, y); g.lineTo(x + 2.2, y - 3); g.stroke();
    };
    tuft(6, 10); tuft(22, 26);
    if (!t.trees.spruce) return;
    const fl = (x, y, c) => {
      g.fillStyle = c;
      for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.257) * 1.5, y + Math.sin(a * 1.257) * 1.5, 1.1, 0, 7); g.fill(); }
      g.fillStyle = "#E9B949"; g.beginPath(); g.arc(x, y, 0.8, 0, 7); g.fill();
    };
    fl(22, 8, "#FFFFFF"); fl(9, 23, "#F6D7DE");
  }),
  bush: () => canvas(22, 22, (g) => {
    g.fillStyle = "#A9C98F";
    for (const [x, y] of [[6, 7], [16, 16]]) { g.beginPath(); g.arc(x - 1.6, y, 2.2, 0, 7); g.arc(x + 1.6, y, 2.2, 0, 7); g.arc(x, y - 1.6, 2.4, 0, 7); g.fill(); }
  }),
};

/** 建物の名前の札（伸び縮みする角丸の札） */
function pillImage() {
  const c = document.createElement("canvas");
  c.width = 48; c.height = 40;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(80,60,30,.25)"; g.beginPath(); g.roundRect(3, 5, 42, 32, 12); g.fill();
  g.fillStyle = "#FFFDF6"; g.strokeStyle = "#A8957A"; g.lineWidth = 2; g.beginPath(); g.roundRect(3, 2, 42, 32, 12); g.fill(); g.stroke();
  return { img: g.getImageData(0, 0, 48, 40), opt: { pixelRatio: 2, stretchX: [[16, 32]], stretchY: [[14, 22]], content: [10, 6, 38, 30] } };
}

const z = (a, b, c, d) => ["interpolate", ["linear"], ["zoom"], a, b, c, d];
const roadW = (base) => ["interpolate", ["exponential", 1.6], ["zoom"], 13, base * 0.5, 16, base * 2.2, 19, base * 9];
const nameExpr = ["coalesce", ["get", "name:ja"], ["get", "name"]];

/** 建物の名前（OSM で名前の付いた大学・学校・図書館などの建物）。どの背景の上にも重ねる */
function nameLayer(visible) {
  return {
    id: "bldg-name", type: "symbol", source: "om", "source-layer": "poi", minzoom: 15.5,
    filter: ["all", ["in", ["get", "class"], ["literal", ["college", "school", "library", "town_hall", "hospital"]]], ["has", "name"]],
    layout: {
      visibility: visible ? "visible" : "none", "text-field": nameExpr, "text-font": ["Noto Sans Regular"],
      "text-size": z(15.5, 11, 18, 13.5), "text-max-width": 8, "text-padding": 4,
      "icon-image": "ui-pill", "icon-text-fit": "both", "icon-text-fit-padding": [3, 7, 3, 7],
      "symbol-sort-key": ["get", "rank"], "text-anchor": "center",
    },
    paint: { "text-color": "#4A3F30", "icon-opacity": 0.95 },
  };
}

function rasterStyle(id, names) {
  const r = RASTERS[id];
  return {
    version: 8, glyphs: GLYPHS,
    sources: { bm: { type: "raster", tiles: r.tiles, tileSize: 256, maxzoom: r.maxzoom, attribution: r.attribution }, om: OM_SOURCE },
    layers: [{ id: "bm", type: "raster", source: "bm" }, nameLayer(names)],
  };
}

function styleFor(name, names = true) {
  if (RASTERS[name]) return rasterStyle(name, names);
  const t = THEMES[name] ?? THEMES[DEFAULT_BASEMAP];
  const N = t === THEMES.nordic;
  const P = (id) => `${N ? "nordic" : "soft"}-${id}`;
  const L = [];
  const fill = (id, layer, filter, paint) => L.push({ id, type: "fill", source: "om", "source-layer": layer, ...(filter && { filter }), paint });
  const pat = (id, layer, filter, img, op) => fill(id, layer, filter, { "fill-pattern": P(img), "fill-opacity": z(13, 0, 15.5, op) });
  const edge = (id, layer, filter, color, w, extra = {}) => L.push({
    id, type: "line", source: "om", "source-layer": layer, ...(filter && { filter }),
    paint: { "line-color": color, "line-width": w, ...extra }, layout: { "line-join": "round" },
  });
  const cls = (v) => ["==", ["get", "class"], v];
  const sub = (a) => ["in", ["get", "subclass"], ["literal", a]];
  const inCls = (a) => ["in", ["get", "class"], ["literal", a]];
  const meadow = ["all", cls("grass"), ["!", sub(["scrub"])]];
  const scrub = ["all", cls("grass"), sub(["scrub"])];

  L.push(N ? { id: "bg", type: "background", paint: { "background-pattern": P("paper") } } : { id: "bg", type: "background", paint: { "background-color": t.paper } });
  fill("resid", "landuse", inCls(["residential", "suburb", "neighbourhood"]), { "fill-color": t.resid });
  fill("campus", "landuse", inCls(["university", "college", "school", "kindergarten"]), { "fill-color": t.campus });
  if (N) edge("campus-edge", "landuse", inCls(["university", "college"]), t.campusEdge, z(13, 1, 17, 2.2), { "line-dasharray": [2, 2], "line-opacity": 0.8 });
  fill("farm", "landcover", cls("farmland"), { "fill-color": t.farm });
  pat("farm-p", "landcover", cls("farmland"), "furrow", 0.8);
  fill("grass", "landcover", meadow, { "fill-color": t.meadow });
  fill("park", "park", null, { "fill-color": t.meadow });
  pat("grass-p", "landcover", meadow, "flower", 0.9);
  fill("scrub", "landcover", scrub, { "fill-color": t.scrub });
  if (N) pat("scrub-p", "landcover", scrub, "bush", 0.9);
  fill("pitch", "landuse", inCls(["pitch", "playground"]), { "fill-color": t.pitch });
  if (N) edge("pitch-edge", "landuse", inCls(["pitch"]), "#FFFFFF", z(15, 0, 18, 2), { "line-opacity": 0.9 });
  if (N) fill("wood-sh", "landcover", cls("wood"), { "fill-color": "rgba(70,90,50,.16)", "fill-translate": [2, 3] });
  fill("wood", "landcover", cls("wood"), { "fill-color": t.wood });
  pat("wood-p", "landcover", cls("wood"), "forest", N ? 1 : 0.9);
  if (N) edge("wood-edge", "landcover", cls("wood"), t.woodEdge, z(13, 0.8, 17, 2.4), { "line-blur": 1, "line-opacity": 0.8 });
  fill("wet", "landcover", cls("wetland"), { "fill-color": t.meadow });
  fill("water", "water", null, { "fill-color": t.water });
  pat("water-p", "water", null, "wave", 0.8);
  if (N) edge("shore", "water", null, t.shore, z(13, 1, 18, 3), { "line-blur": 0.6 });
  L.push({
    id: "waterway", type: "line", source: "om", "source-layer": "waterway",
    paint: { "line-color": t.waterLine, "line-width": z(13, 1, 18, 5) }, layout: { "line-cap": "round", "line-join": "round" },
  });

  const line = (id, filter, color, width, paint = {}, layout = {}) => L.push({
    id, type: "line", source: "om", "source-layer": "transportation", filter,
    paint: { "line-color": color, "line-width": width, ...paint }, layout: { "line-cap": "round", "line-join": "round", ...layout },
  });
  const minor = inCls(["minor", "service", "track", "raceway"]);
  const major = inCls(["motorway", "trunk", "primary", "secondary", "tertiary"]);
  line("path", inCls(["path", "pedestrian"]), t.path, z(15, 0.8, 19, 2.4), { "line-dasharray": [1.5, 2], "line-opacity": z(14.5, 0, 15.5, 0.9) }, { "line-cap": "butt" });
  line("minor-c", minor, t.roadCase, roadW(1.3));
  line("major-c", major, t.majorCase, roadW(2));
  line("minor", minor, t.road, roadW(0.9));
  line("major", major, t.major, roadW(1.5));
  const rail = inCls(["rail", "transit"]);
  if (N) {
    line("rail", rail, "#7C705C", z(13, 2, 18, 5), {}, { "line-cap": "butt" });
    line("rail-d", rail, "#FFFDF6", z(13, 1, 18, 3), { "line-dasharray": [3, 3] }, { "line-cap": "butt" });
  } else {
    line("rail", rail, "#B9AE98", z(13, 1, 18, 2.5), { "line-dasharray": [3, 2] }, { "line-cap": "butt" });
  }

  // 家: 建物ごとに色を変える（OSM の id は末尾が 0 か 2 なので 10 で割ってから振り分ける）
  const houseColor = t.houses.length > 1
    ? ["match", ["%", ["floor", ["/", ["coalesce", ["id"], 0], 10]], t.houses.length], ...t.houses.slice(0, -1).flatMap((c, i) => [i, c]), t.houses.at(-1)]
    : t.houses[0];
  if (N) L.push({ id: "bldg-sh", type: "fill", source: "om", "source-layer": "building", minzoom: 15, paint: { "fill-color": t.houseShadow, "fill-translate": [2, 2.5] } });
  L.push({ id: "bldg", type: "fill", source: "om", "source-layer": "building", minzoom: 14, paint: { "fill-color": houseColor, "fill-outline-color": t.houseLine, "fill-opacity": z(14, 0, 15, 1) } });
  if (N) L.push({ id: "bldg-line", type: "line", source: "om", "source-layer": "building", minzoom: 15.5, paint: { "line-color": t.houseLine, "line-width": z(15.5, 0.5, 19, 1.6), "line-opacity": 0.75 } });

  const text = { "text-color": t.text, "text-halo-color": N ? "#F4EFE3" : "rgba(255,255,255,.95)", "text-halo-width": 2.2 };
  L.push({
    id: "place", type: "symbol", source: "om", "source-layer": "place", filter: inCls(["suburb", "quarter", "neighbourhood", "town", "village"]),
    layout: { "text-field": nameExpr, "text-font": ["Noto Sans Regular"], "text-size": z(12, 11, 17, 14), "text-letter-spacing": 0.15 }, paint: text,
  });
  L.push({
    id: "water-name", type: "symbol", source: "om", "source-layer": "water_name",
    layout: { "text-field": nameExpr, "text-font": ["Noto Sans Regular"], "text-size": 12 }, paint: { ...text, "text-color": "#4F7F9C" },
  });
  L.push(nameLayer(names));
  return { version: 8, glyphs: GLYPHS, sources: { om: OM_SOURCE }, layers: L };
}

// ---- 観測地点 ----------------------------------------------------------------
// 穴のあいた○が集まる形は集合体恐怖症を招きやすいので使わない。品質グレードは塗りの濃さで分ける
// （研究用＝なかまの色／それ以外＝淡い色）。広く見たときは近くの記録を数字入りの丸にまとめ、
// settings.pointsFromZoom（map-settings.js）から 1 件ずつの点にする。

const kindExpr = ["case", ["in", ["coalesce", ["get", "class_scientific"], ""], ["literal", KINDS.filter((k) => k.key !== OTHER).map((k) => k.key)]],
  ["get", "class_scientific"], OTHER];
/** amount > 0 で白に、< 0 で黒に近づける */
const mix = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  const m = (v) => Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  return `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`;
};
const colorMatch = (fn) => ["match", kindExpr, ...KINDS.filter((k) => k.key !== OTHER).flatMap((k) => [k.key, fn(k.color)]), fn(kindOf(OTHER).color)];
const notResearch = ["!=", ["get", "quality_grade"], "research"];

/** 点の描き方。strong は航空写真の上など、背景が濃くて点が埋もれるとき */
function dotPaint(strong) {
  const color = colorMatch((c) => c);
  if (!strong) {
    return {
      shadow: { "circle-color": "rgba(40,30,10,.3)", "circle-radius": z(15, 3, 18, 8.5), "circle-blur": 0.7, "circle-translate": [0, 1.5], "circle-opacity": z(15.5, 0, 16.5, 1) },
      dot: {
        "circle-color": ["case", notResearch, colorMatch((c) => mix(c, 0.58)), color],
        "circle-radius": z(13, 2.6, 18, 6.5),
        "circle-stroke-color": ["case", notResearch, color, "#FFFFFF"],
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 13, ["case", notResearch, 0.8, 1], 18, ["case", notResearch, 1.6, 2]],
      },
    };
  }
  // 写真の上: 淡い色はほとんど白に近づけず、縁を太くして、影も濃くする
  return {
    shadow: { "circle-color": "rgba(0,0,0,.55)", "circle-radius": z(13, 4, 18, 10), "circle-blur": 0.6, "circle-translate": [0, 1.5] },
    dot: {
      "circle-color": ["case", notResearch, colorMatch((c) => mix(c, 0.3)), color],
      "circle-radius": z(13, 3.4, 18, 7.5),
      "circle-stroke-color": ["case", notResearch, colorMatch((c) => mix(c, -0.25)), "#FFFFFF"],
      "circle-stroke-width": z(13, 1.6, 18, 2.6),
    },
  };
}

function addDots(map, source, { id, filter = null, minzoom, maxzoom, strong }) {
  const base = { type: "circle", source, ...(filter && { filter }), ...(minzoom != null && { minzoom }), ...(maxzoom != null && { maxzoom }) };
  const p = dotPaint(strong);
  map.addLayer({ id: `${id}-shadow`, ...base, paint: p.shadow });
  map.addLayer({ id, ...base, paint: p.dot });
}

/**
 * 種の名前（和名。なければ学名）。点の下に出し、重なる名前は MapLibre が自動で間引く。
 * labelsFromZoom から表示する。pointsFromZoom より前は、まとめられていない点（single）にだけ出す
 */
function addLabels(map, settings, strong, visible) {
  const T = settings.pointsFromZoom;
  const L = settings.labelsFromZoom;
  const layer = () => ({
    type: "symbol",
    layout: {
      visibility: visible ? "visible" : "none",
      "text-field": ["coalesce", ["get", "common_name"], ["get", "scientific_name"], ""],
      "text-font": ["Noto Sans Regular"],
      "text-size": z(16, 11, 20, 14),
      "text-anchor": "top",
      "text-offset": [0, 0.75],
      "text-max-width": 8,
      "text-padding": 3,
      // 研究用の記録の名前を優先して残す
      "symbol-sort-key": ["case", notResearch, 1, 0],
    },
    paint: strong
      ? { "text-color": "#FFFFFF", "text-halo-color": "rgba(25,22,12,.85)", "text-halo-width": 1.6 }
      : { "text-color": "#3F3A2E", "text-halo-color": "rgba(255,253,246,.95)", "text-halo-width": 2 },
  });
  if (L < T) map.addLayer({ id: "single-label", source: "obs-c", filter: ["!", ["has", "point_count"]], minzoom: L, maxzoom: T, ...layer() });
  map.addLayer({ id: "obs-label", source: "obs", minzoom: Math.max(L, T), ...layer() });
}
const LABEL_LAYERS = ["single-label", "obs-label"];

const OBS_LAYERS = ["cl-shadow", "cl", "cl-count", "single-shadow", "single", "obs-shadow", "obs", ...LABEL_LAYERS];
export const CLICKABLE = ["single", "obs"];

function addObs(map, fc, settings, strong, labels) {
  for (const id of OBS_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of ["obs", "obs-c"]) if (map.getSource(id)) map.removeSource(id);
  // ズームは小数で指定できる。まとめる計算は整数ズームごとなので、
  //   ・まとめた丸（obs-c）は pointsFromZoom 未満だけ表示
  //   ・1 件ずつの点（obs）は pointsFromZoom 以上だけ表示
  // と、層の表示範囲で切り替える（層の minzoom / maxzoom は小数が使える）
  const T = settings.pointsFromZoom;
  map.addSource("obs-c", { type: "geojson", data: fc, cluster: true, clusterMaxZoom: Math.max(0, Math.ceil(T) - 1), clusterRadius: settings.clusterRadius });
  // 既定の maxzoom 18 だと、それ以上拡大しても近い点が離れて見えないため
  map.addSource("obs", { type: "geojson", data: fc, maxzoom: 21 });
  const isCl = ["has", "point_count"];
  const r = ["step", ["get", "point_count"], 12, 10, 15, 30, 19, 100, 24];
  const cl = { type: "circle", source: "obs-c", filter: isCl, maxzoom: T };
  map.addLayer({ id: "cl-shadow", ...cl, paint: { "circle-color": strong ? "rgba(0,0,0,.4)" : "rgba(60,50,20,.22)", "circle-radius": ["+", r, 1], "circle-blur": 0.5, "circle-translate": [0, 2.5] } });
  map.addLayer({ id: "cl", ...cl, paint: { "circle-color": "#FFFDF6", "circle-radius": r, "circle-stroke-color": "#6E9F5C", "circle-stroke-width": 2.5 } });
  map.addLayer({
    id: "cl-count", type: "symbol", source: "obs-c", filter: isCl, maxzoom: T,
    layout: {
      "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"],
      "text-size": ["step", ["get", "point_count"], 12, 30, 13, 100, 14], "text-allow-overlap": true,
    },
    paint: { "text-color": "#3F6233" },
  });
  // まとめる前でも、近くに仲間のいない記録は点のまま
  addDots(map, "obs-c", { id: "single", filter: ["!", isCl], maxzoom: T, strong });
  addDots(map, "obs", { id: "obs", minzoom: T, strong });
  addLabels(map, settings, strong, labels);
  // 建物の名前は点より上に
  if (map.getLayer("bldg-name")) map.moveLayer("bldg-name");
}

// ---- ポップアップ ------------------------------------------------------------

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** 品質グレードの小さな印（研究用＝緑の ✓、それ以外＝黄色の ?） */
export function gradeMark(research, label) {
  return research
    ? `<span class="gm gm-r" title="${esc(label)}"><svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
    : `<span class="gm gm-n" title="${esc(label)}" aria-hidden="true">?</span>`;
}

export function popupHtml(props) {
  const m = popupModel(props);
  const photo = m.photo
    ? `<button type="button" class="pop-photo" data-zoom-obs="${esc(props.obs_id)}" aria-label="写真を拡大"><img src="${esc(m.photo.url)}" alt="${esc(m.title)}の写真" loading="lazy"></button>
       <div class="pop-credit">${esc(m.photo.credit)}</div>`
    : "";
  return `<div class="pop" style="--c:${colorFor(kindKey(props))}">${photo}
    <span class="gchip ${m.grade.research ? "r" : "n"}">${gradeMark(m.grade.research, m.grade.label)}${esc(m.grade.label)}</span>
    <b class="pop-title">${esc(m.title)}</b>
    ${m.subtitle ? `<i class="pop-sci">${esc(m.subtitle)}</i>` : ""}
    <small class="pop-meta">${esc(m.date)}${m.user ? `　${esc(m.user)}` : ""}</small>
    ${m.obscured ? '<small class="pop-note">位置はぼかされています</small>' : ""}
    ${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener">iNaturalist で見る</a>` : ""}
  </div>`;
}

function openPopup(map, coords, props) {
  new maplibregl.Popup({ maxWidth: "260px", offset: 12 }).setLngLat(coords).setHTML(popupHtml(props)).addTo(map);
}

// ---- 地図 --------------------------------------------------------------------

/**
 * opts: { basemap, names, settings: { pointsFromZoom, clusterRadius }, center, zoom }
 * 返す map には次を足す:
 *   setObservations(features) / setBasemap(id) / basemap() / setBuildingNames(on) / buildingNames()
 *   setSpeciesLabels(on) / speciesLabels()
 *   setClusterSettings(partial) / clusterSettings()（pointsFromZoom・clusterRadius・labelsFromZoom）
 */
export async function createMap(container, opts = {}) {
  let basemap = isBasemap(opts.basemap) ? opts.basemap : DEFAULT_BASEMAP;
  let names = opts.names ?? true;
  let labels = opts.labels ?? true;
  const settings = { ...MAP_SETTINGS, ...opts.settings };
  let fc = { type: "FeatureCollection", features: [] };

  const map = new maplibregl.Map({
    container, style: styleFor(basemap, names), center: opts.center ?? [141.5135, 43.0745], zoom: opts.zoom ?? 15.3, maxZoom: 21,
    attributionControl: { compact: true },
    // 日本語の文字は端末で描く（日本語の字形をダウンロードしなくて済む）
    localIdeographFontFamily: "'Kiwi Maru', 'Hiragino Maru Gothic ProN', 'Hiragino Sans', 'Yu Gothic UI', 'Meiryo', sans-serif",
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.GeolocateControl({}), "top-right");

  map.on("styleimagemissing", (e) => {
    if (map.hasImage(e.id)) return;
    if (e.id === "ui-pill") { const p = pillImage(); map.addImage(e.id, p.img, p.opt); return; }
    const [theme, id] = e.id.split("-");
    if (PATTERNS[id] && THEMES[theme]) map.addImage(e.id, PATTERNS[id](THEMES[theme]), { pixelRatio: 2 });
  });
  const draw = () => addObs(map, fc, settings, STRONG_DOTS.has(basemap), labels);
  map.on("style.load", draw);

  // まとまりの丸を押すと、分かれるところまで近づく
  map.on("click", "cl", async (e) => {
    const f = e.features[0];
    const zoom = await map.getSource("obs-c").getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(Math.max(zoom + 0.2, map.getZoom() + 1), settings.pointsFromZoom + 0.3) });
  });
  for (const id of CLICKABLE) map.on("click", id, (e) => openPopup(map, e.features[0].geometry.coordinates, e.features[0].properties));
  for (const id of ["cl", ...CLICKABLE]) {
    map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
  }
  await new Promise((resolve) => map.once("load", resolve));

  map.setObservations = (features) => {
    fc = { type: "FeatureCollection", features };
    for (const id of ["obs", "obs-c"]) map.getSource(id)?.setData(fc);
  };
  map.setBasemap = (id) => {
    if (!isBasemap(id) || id === basemap) return;
    basemap = id;
    map.setStyle(styleFor(id, names)); // 読み込み後の style.load で観測地点を描き直す
  };
  map.basemap = () => basemap;
  map.setBuildingNames = (on) => {
    names = on;
    if (map.getLayer("bldg-name")) map.setLayoutProperty("bldg-name", "visibility", on ? "visible" : "none");
  };
  map.buildingNames = () => names;
  map.setSpeciesLabels = (on) => {
    labels = on;
    for (const id of LABEL_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  };
  map.speciesLabels = () => labels;
  map.setClusterSettings = (s) => { Object.assign(settings, s); draw(); };
  map.clusterSettings = () => ({ pointsFromZoom: settings.pointsFromZoom, clusterRadius: settings.clusterRadius, labelsFromZoom: settings.labelsFromZoom });
  return map;
}

/** ギャラリーなどから 1 件の観測へ移動して、ポップアップを開く */
export function showObservation(map, feature, padding = {}) {
  const coords = feature.geometry.coordinates;
  // 地点を画面中央より下に置き、上に開くポップアップが画面に収まるようにする
  const h = map.getContainer().clientHeight;
  const left = padding.left ?? 0;
  const bottom = padding.bottom ?? 0;
  map.flyTo({ center: coords, zoom: Math.max(map.getZoom(), 18), duration: 900, offset: [left / 2, Math.min(180, h / 4) - bottom / 2] });
  map.once("moveend", () => openPopup(map, coords, feature.properties));
}

/** features がすべて入るように地図を合わせる。padding はサイドバーなどで隠れる分 */
export function fitTo(map, features, { animate = false, padding = {} } = {}) {
  if (!features.length) return;
  const b = new maplibregl.LngLatBounds();
  for (const f of features) b.extend(f.geometry.coordinates);
  const pad = { top: 70, right: 60, bottom: 60, left: 40 };
  for (const k of Object.keys(pad)) pad[k] += padding[k] ?? 0;
  map.fitBounds(b, { padding: pad, maxZoom: 17, duration: animate ? 600 : 0 });
}
