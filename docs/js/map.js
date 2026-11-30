// 地図・クラスター・アイコン・写真マーカー・ポップアップ・背景地図
/* global maplibregl */
import { popupModel, thumbUrl, UNCLASSIFIED } from "./model.js";

export const CLASS_COLORS = {
  Aves: "#3a4f63",
  Insecta: "#8b3a3a",
  Gastropoda: "#f2b8c6",
  Mammalia: "#22c5d9",
  Arachnida: "#e377c2",
  Agaricomycetes: "#5b5bd6",
  Amphibia: "#a8325e",
  Reptilia: "#777777",
  Magnoliopsida: "#2f7d4f",
  Liliopsida: "#c9a227",
  Polypodiopsida: "#7fa650",
  Pinopsida: "#1f5e3a",
  Malacostraca: "#d9822b",
  Pezizomycetes: "#9c6bb0",
  Clitellata: "#b07a5b",
  Actinopterygii: "#3b7fc4",
};
export const DEFAULT_COLOR = "#888888";
const CLUSTER_COLOR = "#2e6b4f";
const ICON_PX = 30;
/** これより引くとクラスター（◯）にまとめる。キャンパス全体が収まる 14 前後では種ごとに表示する */
const CLUSTER_MAX_ZOOM = 13;
/** 和名ラベルを出し始めるズーム */
const LABEL_MIN_ZOOM = 16;
/** 写真マーカーの上限（重くならないように） */
const PHOTO_MARKER_LIMIT = 400;

export function colorFor(cls) {
  return CLASS_COLORS[cls] ?? DEFAULT_COLOR;
}

const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
export const BASEMAPS = [
  {
    id: "osm", label: "OpenStreetMap",
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], maxzoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
  },
  { id: "gsi-pale", label: "地理院 淡色", tiles: ["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"], maxzoom: 18, attribution: GSI_ATTR },
  { id: "gsi-std", label: "地理院 標準", tiles: ["https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png"], maxzoom: 18, attribution: GSI_ATTR },
  { id: "gsi-photo", label: "航空写真", tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"], maxzoom: 18, attribution: GSI_ATTR },
];
export const DEFAULT_BASEMAP = "osm";

function styleFor(basemapId) {
  const sources = {};
  const layers = [];
  for (const b of BASEMAPS) {
    sources[`bm-${b.id}`] = { type: "raster", tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.attribution };
    layers.push({ id: `bm-${b.id}`, type: "raster", source: `bm-${b.id}`, layout: { visibility: b.id === basemapId ? "visible" : "none" } });
  }
  return { version: 8, glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf", sources, layers };
}

export function setBasemap(map, basemapId) {
  for (const b of BASEMAPS) map.setLayoutProperty(`bm-${b.id}`, "visibility", b.id === basemapId ? "visible" : "none");
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function popupHtml(props) {
  const m = popupModel(props);
  const photo = m.photo
    ? `<button type="button" class="zoom" data-zoom-obs="${escapeHtml(props.obs_id)}" aria-label="写真を拡大"><img src="${escapeHtml(m.photo.url)}" alt="${escapeHtml(m.title)}の写真" loading="lazy"><span class="zoom-hint" aria-hidden="true">クリックで拡大</span></button><div class="credit">${escapeHtml(m.photo.credit)}</div>`
    : "";
  return `<div class="popup">${photo}
    <div class="title">${escapeHtml(m.title)}</div>
    ${m.subtitle ? `<div class="sci">${escapeHtml(m.subtitle)}</div>` : ""}
    <div class="date">観測日 ${escapeHtml(m.date)}</div>
    ${m.obscured ? '<div class="note">位置はぼかされています</div>' : ""}
    ${m.link ? `<a href="${escapeHtml(m.link)}" target="_blank" rel="noopener">iNaturalist で見る</a>` : ""}
  </div>`;
}

function openPopup(map, coords, props, offset = 12) {
  new maplibregl.Popup({ maxWidth: "260px", offset }).setLngLat(coords).setHTML(popupHtml(props)).addTo(map);
}

/** ギャラリーなどから 1 件の観測へ移動して、ポップアップを開く */
export function showObservation(map, feature) {
  const coords = feature.geometry.coordinates;
  // 地点を画面中央より下に置き、上に開くポップアップが画面に収まるようにする
  map.flyTo({ center: coords, zoom: Math.max(map.getZoom(), 18), duration: 900, offset: [0, Math.min(180, map.getContainer().clientHeight / 4)] });
  map.once("moveend", () => openPopup(map, coords, feature.properties));
}

async function loadIcon(map, name, url) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  map.addImage(name, img, { pixelRatio: Math.max(img.width, img.height) / ICON_PX });
}

const classExpr = ["coalesce", ["get", "class_scientific"], UNCLASSIFIED];
const hasPhotoExpr = ["to-boolean", ["coalesce", ["get", "photo_url"], ""]];
const unclustered = ["!", ["has", "point_count"]];

/** icons: { [class_scientific]: url } */
export async function createMap(container, icons = {}, { basemap = DEFAULT_BASEMAP, center = [141.51, 43.07], zoom = 14 } = {}) {
  const map = new maplibregl.Map({
    container, style: styleFor(basemap), center, zoom, maxZoom: 21, // 背景タイルは最大ズームより先は拡大表示（少しぼやける）
    attributionControl: { compact: true },
    // 和名ラベルの日本語は端末のフォントで描く
    localIdeographFontFamily: "'Zen Kaku Gothic New', 'Hiragino Sans', 'Yu Gothic UI', 'Meiryo', sans-serif",
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.GeolocateControl({}), "top-right");
  await new Promise((resolve) => map.on("load", resolve));

  const iconClasses = [];
  await Promise.all(Object.entries(icons).map(async ([cls, url]) => {
    try {
      await loadIcon(map, `icon-${cls}`, url);
      iconClasses.push(cls);
    } catch (e) {
      console.warn("アイコンを読み込めませんでした", cls, url, e);
    }
  }));

  map.addSource("obs", {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
    cluster: true,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    clusterRadius: 36,
    // 既定の 18 だと、それ以上拡大しても近い点が離れて見えないため
    maxzoom: 21,
  });
  map.addLayer({
    id: "clusters", type: "circle", source: "obs", filter: ["has", "point_count"],
    paint: {
      "circle-color": CLUSTER_COLOR, "circle-opacity": 0.9, "circle-stroke-color": "#fff", "circle-stroke-width": 2,
      "circle-radius": ["step", ["get", "point_count"], 14, 20, 18, 100, 23, 300, 28],
    },
  });
  map.addLayer({
    id: "cluster-count", type: "symbol", source: "obs", filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Open Sans Semibold"], "text-size": 12 },
    paint: { "text-color": "#fff" },
  });
  const hasIcon = ["in", classExpr, ["literal", iconClasses]];
  const colorMatch = ["match", classExpr, ...Object.entries(CLASS_COLORS).flat(), DEFAULT_COLOR];
  map.addLayer({
    id: "obs-dot", type: "circle", source: "obs", filter: ["all", unclustered, ["!", hasIcon]],
    paint: {
      "circle-color": colorMatch, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 4, 17, 7],
    },
  });
  map.addLayer({
    id: "obs-icon", type: "symbol", source: "obs", filter: ["all", unclustered, hasIcon],
    layout: {
      "icon-image": ["concat", "icon-", classExpr],
      "icon-allow-overlap": true,
      // アイコンが和名ラベルの配置を邪魔しないように
      "icon-ignore-placement": true,
      "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 15, 0.8, 17, 1, 19, 1.15, 21, 1.35],
    },
  });
  map.addLayer({
    id: "obs-label", type: "symbol", source: "obs", filter: unclustered, minzoom: LABEL_MIN_ZOOM,
    layout: {
      "text-field": ["coalesce", ["get", "common_name"], ["get", "scientific_name"], ""],
      "text-font": ["Open Sans Semibold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], LABEL_MIN_ZOOM, 11, 19, 13, 21, 15],
      "text-anchor": "top",
      "text-offset": [0, 1.3],
      "text-max-width": 8,
      "text-padding": 2,
    },
    paint: { "text-color": "#1d2b24", "text-halo-color": "rgba(255,255,255,.92)", "text-halo-width": 1.6 },
  });

  map.on("click", "clusters", async (e) => {
    const f = e.features[0];
    const zoom = await map.getSource("obs").getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.max(zoom, CLUSTER_MAX_ZOOM + 1) });
  });
  for (const layer of ["obs-dot", "obs-icon"]) {
    map.on("click", layer, (e) => {
      const f = e.features[0];
      openPopup(map, f.geometry.coordinates, f.properties);
    });
  }
  for (const layer of ["clusters", "obs-dot", "obs-icon"]) {
    map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
  }

  setupPhotoMarkers(map);
  return map;
}

// ---- 写真モード ---------------------------------------------------------------
// 個別の点を、iNaturalist の写真サムネイルを丸く切り抜いた HTML マーカーで表す。
// 写真のない観測は従来どおりアイコン/点で表示する。

const photo = { mode: "icon", markers: new Map() };

function photoMarkerEl(map, ft) {
  const p = ft.properties;
  const el = document.createElement("button");
  el.type = "button";
  el.className = "photo-marker";
  el.style.setProperty("--ring", colorFor(p.class_scientific ?? UNCLASSIFIED));
  el.setAttribute("aria-label", `${p.common_name || p.scientific_name || UNCLASSIFIED}の写真`);
  const img = document.createElement("img");
  img.src = thumbUrl(p.photo_url);
  img.alt = "";
  img.decoding = "async";
  el.append(img);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    openPopup(map, ft.geometry.coordinates, p, 22);
  });
  return el;
}

function refreshPhotoMarkers(map) {
  const keep = new Set();
  if (photo.mode === "photo") {
    const bounds = map.getBounds();
    const feats = map.querySourceFeatures("obs", { filter: ["all", unclustered, hasPhotoExpr] });
    for (const ft of feats) {
      if (keep.size >= PHOTO_MARKER_LIMIT) break;
      const id = ft.properties.obs_id;
      if (keep.has(id) || !bounds.contains(ft.geometry.coordinates)) continue;
      keep.add(id);
      if (!photo.markers.has(id)) {
        const m = new maplibregl.Marker({ element: photoMarkerEl(map, ft) }).setLngLat(ft.geometry.coordinates).addTo(map);
        photo.markers.set(id, m);
      }
    }
  }
  for (const [id, m] of photo.markers) {
    if (!keep.has(id)) { m.remove(); photo.markers.delete(id); }
  }
}

function setupPhotoMarkers(map) {
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; refreshPhotoMarkers(map); });
  };
  map.on("moveend", schedule);
  // タイルの読み込みが終わった時点でも取り直す（読み込み途中のタイルの点が抜けないように）
  map.on("idle", schedule);
  map.on("sourcedata", (e) => { if (e.sourceId === "obs" && e.isSourceLoaded) schedule(); });
  photo.schedule = schedule;
}

/**
 * mode: "icon"（分類の形） | "dot"（分類の色の丸） | "photo"（観測写真。写真なしはアイコン）
 */
export function setDisplayMode(map, mode) {
  photo.mode = mode;
  const hasIcon = map.getFilter("obs-icon")[2];
  if (mode === "dot") {
    map.setFilter("obs-icon", ["all", unclustered, hasIcon, false]);
    map.setFilter("obs-dot", ["all", unclustered, true, true]);
  } else {
    const base = mode === "photo" ? ["!", hasPhotoExpr] : true;
    map.setFilter("obs-icon", ["all", unclustered, hasIcon, base]);
    map.setFilter("obs-dot", ["all", unclustered, ["!", hasIcon], base]);
  }
  map.setLayoutProperty("obs-label", "text-offset", [0, { photo: 2.1, dot: 0.9, icon: 1.3 }[mode]]);
  refreshPhotoMarkers(map);
}

export function setObservations(map, features) {
  map.getSource("obs").setData({ type: "FeatureCollection", features });
}

export function fitTo(map, features, { animate = false } = {}) {
  if (!features.length) return;
  const b = new maplibregl.LngLatBounds();
  for (const f of features) b.extend(f.geometry.coordinates);
  // 広い画面では左右のパネルに隠れないよう余白を取る
  const wide = map.getContainer().clientWidth >= 1000;
  const padding = wide ? { top: 90, bottom: 60, left: 330, right: 330 } : 50;
  map.fitBounds(b, { padding, maxZoom: 17, duration: animate ? 600 : 0 });
}
