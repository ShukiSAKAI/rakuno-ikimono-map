// 起動と状態管理
import { applyFilters, toggleSpecies } from "./model.js";
import { createMap, setObservations, fitTo, setBasemap, setDisplayMode, BASEMAPS, DEFAULT_BASEMAP } from "./map.js";
import {
  renderFilterPanel, renderSpeciesPanel, renderLegend, renderCharts, renderActiveBar, renderViewControl,
  setupPanelToggles, setupChartsDialog,
} from "./panels.js";

const EMPTY_FILTERS = { class: null, order: null, family: null, genus: null, species: null, dateFrom: null, dateTo: null };

const saved = {
  get(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* 保存できなくても動作は続ける */ } },
};

export const state = {
  features: [], filters: { ...EMPTY_FILTERS }, meta: null, icons: {}, map: null, visible: [],
  view: {
    basemap: BASEMAPS.some((b) => b.id === saved.get("basemap")) ? saved.get("basemap") : DEFAULT_BASEMAP,
    mode: saved.get("markerMode") === "photo" ? "photo" : "icon",
  },
};

const els = {};

async function loadJson(url, fallback) {
  try {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`${r.status}`);
    return await r.json();
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw e;
  }
}

async function loadIcons() {
  const manifest = await loadJson("icons/manifest.json", {});
  return Object.fromEntries(Object.entries(manifest).map(([cls, file]) => [cls, `icons/${file}`]));
}

const chartActions = {
  onPickClass: (cls) => {
    onFiltersChanged({ ...EMPTY_FILTERS, dateFrom: state.filters.dateFrom, dateTo: state.filters.dateTo, class: cls });
  },
  onToggleSpecies: (sci) => {
    els.charts.close();
    onFiltersChanged({ ...state.filters, species: toggleSpecies(state.filters.species, sci) });
  },
};

export function onFiltersChanged(filters, { fit = true, animate = true } = {}) {
  state.filters = filters;
  state.visible = applyFilters(state.features, filters);
  // 種一覧には、種の選択以外の条件で絞った候補を出す（選んでいない種も追加で選べるように）
  const base = filters.species ? applyFilters(state.features, { ...filters, species: null }) : state.visible;
  setObservations(state.map, state.visible);
  if (fit) fitTo(state.map, state.visible, { animate });
  renderFilterPanel(els.filter, state, state.visible, (f) => onFiltersChanged(f));
  renderActiveBar(els.active, state, (f) => onFiltersChanged(f));
  renderSpeciesPanel(els.species, base, filters.species, state.icons,
    (sci) => onFiltersChanged({ ...state.filters, species: toggleSpecies(state.filters.species, sci) }),
    () => onFiltersChanged({ ...state.filters, species: null }));
  renderLegend(els.legend, state.visible, state.icons);
  if (els.charts.open) renderCharts(els.charts, state.visible, state.icons, chartActions);
  return state.visible;
}

function drawViewControl() {
  renderViewControl(els.view, state.view,
    (bm) => { state.view.basemap = bm; saved.set("basemap", bm); setBasemap(state.map, bm); drawViewControl(); },
    (mode) => { state.view.mode = mode; saved.set("markerMode", mode); setDisplayMode(state.map, mode); drawViewControl(); });
}

function setupViewToggle() {
  const btn = document.getElementById("btn-view");
  const close = () => { els.view.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = els.view.hidden;
    els.view.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  });
  els.view.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
}

async function main() {
  els.filter = document.querySelector("#panel-filter .panel-body");
  els.species = document.querySelector("#panel-species .panel-body");
  els.legend = document.getElementById("legend");
  els.charts = document.getElementById("charts");
  els.active = document.getElementById("active-bar");
  els.view = document.getElementById("view-control");
  setupPanelToggles();
  setupViewToggle();
  setupChartsDialog(els.charts, document.getElementById("btn-charts"), () => renderCharts(els.charts, state.visible, state.icons, chartActions));

  const [geo, meta, icons] = await Promise.all([
    loadJson("data/observations.geojson"),
    loadJson("data/meta.json", null),
    loadIcons(),
  ]);
  state.features = geo.features;
  state.meta = meta;
  state.icons = icons;
  state.map = await createMap(document.getElementById("map"), icons, { basemap: state.view.basemap });
  setDisplayMode(state.map, state.view.mode);
  drawViewControl();
  onFiltersChanged(state.filters, { animate: false });
  document.getElementById("loading").hidden = true;
}

main().catch((e) => {
  console.error(e);
  document.getElementById("loading").textContent = "データを読み込めませんでした。時間をおいて再読み込みしてください。";
});
