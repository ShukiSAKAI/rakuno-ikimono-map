// 起動と状態管理
import { applyFilters } from "./model.js";
import { createMap, setObservations, fitTo } from "./map.js";
import {
  renderFilterPanel, renderSpeciesPanel, renderLegend, renderCharts, setupPanelToggles, setupChartsDialog,
} from "./panels.js";

const EMPTY_FILTERS = { class: null, order: null, family: null, genus: null, species: null, dateFrom: null, dateTo: null };

export const state = { features: [], filters: { ...EMPTY_FILTERS }, meta: null, icons: {}, map: null, visible: [] };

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

export function onFiltersChanged(filters, { fit = true } = {}) {
  state.filters = filters;
  state.visible = applyFilters(state.features, filters);
  setObservations(state.map, state.visible);
  if (fit) fitTo(state.map, state.visible);
  renderFilterPanel(els.filter, state, state.visible, (f) => onFiltersChanged(f));
  renderSpeciesPanel(els.species, state.visible, state.icons, (sci) => onFiltersChanged({ ...state.filters, species: sci }));
  renderLegend(els.legend, state.visible, state.icons);
  if (els.charts.open) renderCharts(els.charts, state.visible);
  return state.visible;
}

async function main() {
  els.filter = document.querySelector("#panel-filter .panel-body");
  els.species = document.querySelector("#panel-species .panel-body");
  els.legend = document.getElementById("legend");
  els.charts = document.getElementById("charts");
  setupPanelToggles();
  setupChartsDialog(els.charts, document.getElementById("btn-charts"), () => renderCharts(els.charts, state.visible));

  const [geo, meta, icons] = await Promise.all([
    loadJson("data/observations.geojson"),
    loadJson("data/meta.json", null),
    loadIcons(),
  ]);
  state.features = geo.features;
  state.meta = meta;
  state.icons = icons;
  state.map = await createMap(document.getElementById("map"), icons);
  onFiltersChanged(state.filters);
  document.getElementById("loading").hidden = true;
}

main().catch((e) => {
  console.error(e);
  document.getElementById("loading").textContent = "データを読み込めませんでした。時間をおいて再読み込みしてください。";
});
