// 地図・クラスター・アイコン・ポップアップ
/* global maplibregl */
import { popupModel, UNCLASSIFIED } from "./model.js";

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
const CLUSTER_COLOR = "#3a4f63";
const ICON_PX = 30;

export function colorFor(cls) {
  return CLASS_COLORS[cls] ?? DEFAULT_COLOR;
}

const STYLE = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {
    gsi: {
      type: "raster",
      tiles: ["https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 18,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
    },
  },
  layers: [{ id: "gsi", type: "raster", source: "gsi" }],
};

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function popupHtml(props) {
  const m = popupModel(props);
  const photo = m.photo
    ? `<img src="${escapeHtml(m.photo.url)}" alt="${escapeHtml(m.title)}の写真" loading="lazy"><div class="credit">${escapeHtml(m.photo.credit)}</div>`
    : "";
  return `<div class="popup">${photo}
    <div class="title">${escapeHtml(m.title)}</div>
    ${m.subtitle ? `<div class="sci">${escapeHtml(m.subtitle)}</div>` : ""}
    <div>観測日: ${escapeHtml(m.date)}</div>
    ${m.obscured ? '<div class="note">位置はぼかされています</div>' : ""}
    ${m.link ? `<a href="${escapeHtml(m.link)}" target="_blank" rel="noopener">iNaturalist で見る</a>` : ""}
  </div>`;
}

async function loadIcon(map, name, url) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  map.addImage(name, img, { pixelRatio: Math.max(img.width, img.height) / ICON_PX });
}

const classExpr = ["coalesce", ["get", "class_scientific"], UNCLASSIFIED];

/** icons: { [class_scientific]: url } */
export async function createMap(container, icons = {}) {
  const map = new maplibregl.Map({ container, style: STYLE, center: [141.51, 43.07], zoom: 14, maxZoom: 18, attributionControl: { compact: true } });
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
    clusterMaxZoom: 16,
    clusterRadius: 50,
  });
  map.addLayer({
    id: "clusters", type: "circle", source: "obs", filter: ["has", "point_count"],
    paint: {
      "circle-color": CLUSTER_COLOR, "circle-opacity": 0.85, "circle-stroke-color": "#fff", "circle-stroke-width": 2,
      "circle-radius": ["step", ["get", "point_count"], 14, 20, 18, 100, 24, 300, 30],
    },
  });
  map.addLayer({
    id: "cluster-count", type: "symbol", source: "obs", filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Open Sans Semibold"], "text-size": 12 },
    paint: { "text-color": "#fff" },
  });
  const unclustered = ["!", ["has", "point_count"]];
  const hasIcon = ["in", classExpr, ["literal", iconClasses]];
  const colorMatch = ["match", classExpr, ...Object.entries(CLASS_COLORS).flat(), DEFAULT_COLOR];
  map.addLayer({
    id: "obs-dot", type: "circle", source: "obs", filter: ["all", unclustered, ["!", hasIcon]],
    paint: { "circle-color": colorMatch, "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 },
  });
  map.addLayer({
    id: "obs-icon", type: "symbol", source: "obs", filter: ["all", unclustered, hasIcon],
    layout: { "icon-image": ["concat", "icon-", classExpr], "icon-allow-overlap": true },
  });

  map.on("click", "clusters", async (e) => {
    const f = e.features[0];
    const zoom = await map.getSource("obs").getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom });
  });
  for (const layer of ["obs-dot", "obs-icon"]) {
    map.on("click", layer, (e) => {
      const f = e.features[0];
      new maplibregl.Popup({ maxWidth: "260px" }).setLngLat(f.geometry.coordinates).setHTML(popupHtml(f.properties)).addTo(map);
    });
  }
  for (const layer of ["clusters", "obs-dot", "obs-icon"]) {
    map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
  }
  return map;
}

export function setObservations(map, features) {
  map.getSource("obs").setData({ type: "FeatureCollection", features });
}

export function fitTo(map, features) {
  if (!features.length) return;
  const b = new maplibregl.LngLatBounds();
  for (const f of features) b.extend(f.geometry.coordinates);
  map.fitBounds(b, { padding: 60, maxZoom: 16, duration: 0 });
}
