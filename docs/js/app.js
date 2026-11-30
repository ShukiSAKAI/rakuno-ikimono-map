// 起動と状態管理
import { applyFilters, toggleSpecies, withinBounds, photoSiblings, encodeHash, decodeHash } from "./model.js";
import { createMap, setObservations, fitTo, setBasemap, setDisplayMode, showObservation, BASEMAPS, DEFAULT_BASEMAP } from "./map.js";
import { renderGallery } from "./gallery.js";
import {
  renderFilterPanel, renderSpeciesPanel, refreshSpeciesInView, renderLegend, renderCharts, renderActiveBar, renderViewControl,
  setupChartsDialog, setSymbolMode, openLightbox,
} from "./panels.js";
import { setupPanels } from "./layout.js";

const EMPTY_FILTERS = { class: null, order: null, family: null, genus: null, species: null, dateFrom: null, dateTo: null };
const MODES = ["icon", "dot", "photo"];
const PAGES = ["map", "gallery", "zukan"];

const saved = {
  get(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* 保存できなくても動作は続ける */ } },
};

// 共有リンク（URL の # 以降）で指定された表示を、保存済みの設定より優先する
const fromUrl = decodeHash(location.hash);
const validBasemap = (id) => BASEMAPS.some((b) => b.id === id);
const pick = (cands, ok, fallback) => cands.find((v) => v != null && ok(v)) ?? fallback;

export const state = {
  features: [], filters: fromUrl.filters, meta: null, icons: {}, map: null, visible: [], base: [],
  view: {
    basemap: pick([fromUrl.view.basemap, saved.get("basemap")], validBasemap, DEFAULT_BASEMAP),
    // 初期表示は分類の色の丸（キャンパス全体を見たときに一番すっきり見えるため）
    mode: pick([fromUrl.view.mode, saved.get("markerMode")], (m) => MODES.includes(m), "dot"),
    // 地図 / 写真ギャラリー / 図鑑
    page: pick([fromUrl.view.page], (p) => PAGES.includes(p), "map"),
  },
};

/** いまの表示を URL に反映する（履歴は増やさない） */
function syncUrl() {
  if (!state.map) return;
  const c = state.map.getCenter();
  const hash = encodeHash({
    filters: state.filters,
    view: { zoom: state.map.getZoom(), lat: c.lat, lng: c.lng, mode: state.view.mode, basemap: state.view.basemap, page: state.view.page },
  });
  history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
}

function showToast(html) {
  const t = document.getElementById("toast");
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { t.hidden = true; }, 4000);
}

function setupShare() {
  document.getElementById("btn-share").addEventListener("click", async () => {
    syncUrl();
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast("この表示へのリンクをコピーしました");
    } catch {
      // クリップボードが使えない環境では、URL を表示して手でコピーしてもらう
      const esc = url.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      showToast(`リンクをコピーできませんでした。次の URL を選択してコピーしてください<input readonly value="${esc}" onfocus="this.select()">`);
    }
  });
}

const els = {};
let layout = null;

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

/** 綱だけで絞り込む（期間は残す）。同じ綱をもう一度選ぶと解除 */
function pickClass(cls) {
  const same = state.filters.class === cls && !state.filters.order && !state.filters.family && !state.filters.genus;
  onFiltersChanged({ ...EMPTY_FILTERS, dateFrom: state.filters.dateFrom, dateTo: state.filters.dateTo, class: same ? null : cls });
}

const chartActions = {
  onPickClass: pickClass,
  onToggleSpecies: (sci) => {
    els.charts.close();
    onFiltersChanged({ ...state.filters, species: toggleSpecies(state.filters.species, sci) });
  },
};

function featuresInView() {
  const b = state.map.getBounds();
  return withinBounds(state.base, { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
}

export function onFiltersChanged(filters, { fit = true, animate = true } = {}) {
  state.filters = filters;
  state.visible = applyFilters(state.features, filters);
  // 種一覧には、種の選択以外の条件で絞った候補を出す（選んでいない種も追加で選べるように）
  state.base = filters.species ? applyFilters(state.features, { ...filters, species: null }) : state.visible;
  setObservations(state.map, state.visible);
  if (fit) fitTo(state.map, state.visible, { animate });
  renderFilterPanel(els.filter, state, state.visible, (f) => onFiltersChanged(f));
  renderActiveBar(els.active, state, (f) => onFiltersChanged(f));
  renderSpeciesPanel(els.species, {
    base: state.base,
    inView: featuresInView,
    selected: filters.species,
    icons: state.icons,
    // 「地図に映っている種」から選んだときは、いまの表示範囲を保つ
    onToggle: (sci, { fromView } = {}) => onFiltersChanged({ ...state.filters, species: toggleSpecies(state.filters.species, sci) }, { fit: !fromView }),
    onClear: () => onFiltersChanged({ ...state.filters, species: null }),
  });
  renderLegend(els.legend, state.visible, state.icons, filters.class, pickClass);
  if (els.charts.open) renderCharts(els.charts, state.visible, state.icons, chartActions);
  if (state.view.page !== "map") drawGallery();
  syncUrl(); // 地図が動くときは moveend でもう一度反映される
  return state.visible;
}

function rerenderSymbols() {
  setSymbolMode(state.view.mode);
  if (state.map) onFiltersChanged(state.filters, { fit: false });
}

function drawViewControl() {
  renderViewControl(els.view, state.view, {
    onBasemap: (bm) => { state.view.basemap = bm; saved.set("basemap", bm); setBasemap(state.map, bm); drawViewControl(); syncUrl(); },
    onMode: (mode) => {
      state.view.mode = mode;
      saved.set("markerMode", mode);
      setDisplayMode(state.map, mode);
      drawViewControl();
      rerenderSymbols();
    },
    onResetLayout: () => layout.reset(),
  });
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

/** 拡大表示から地図へ: その観測の場所へ移動してポップアップを開く */
function locate(props) {
  const ft = state.features.find((f) => f.properties.obs_id === props.obs_id);
  if (!ft) return;
  setPage("map");
  showObservation(state.map, ft);
}

function openPhotos(list, index, label) {
  openLightbox(document.getElementById("lightbox"), list, index, { label, onLocate: locate });
}

const galleryActions = {
  onOpen: openPhotos,
  onShowOnMap: (sci) => {
    setPage("map");
    onFiltersChanged({ ...state.filters, species: [sci] });
  },
  onPickClass: (cls) => pickClass(cls),
};

function drawGallery() {
  renderGallery(els.gallery, state.view.page, state.visible, state.icons, { ...galleryActions, activeClass: state.filters.class });
}

/** 地図 / 写真 / 図鑑 の切り替え */
function setPage(page) {
  const changed = state.view.page !== page;
  state.view.page = page;
  document.body.dataset.page = page;
  els.gallery.hidden = page === "map";
  document.querySelectorAll("#page-switch [data-page]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.page === page)));
  if (page !== "map") {
    drawGallery();
    if (changed) els.gallery.scrollTop = 0;
  }
  syncUrl();
}

/** ポップアップ・表の写真をクリックしたら拡大表示（同じ種の写真を前後に送れる） */
function setupLightbox() {
  const dlg = document.getElementById("lightbox");
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-zoom-obs]");
    if (!btn) return;
    const id = Number(btn.dataset.zoomObs);
    const ft = state.features.find((f) => f.properties.obs_id === id);
    if (!ft) return;
    const list = photoSiblings(state.visible.length ? state.visible : state.features, ft.properties);
    const all = list.some((p) => p.obs_id === id) ? list : [ft.properties];
    openLightbox(dlg, all, all.findIndex((p) => p.obs_id === id), { onLocate: locate });
  });
}

async function main() {
  els.filter = document.querySelector("#panel-filter .panel-body");
  els.species = document.querySelector("#panel-species .panel-body");
  els.legend = document.querySelector("#panel-legend .panel-body");
  els.charts = document.getElementById("charts");
  els.active = document.getElementById("active-bar");
  els.view = document.getElementById("view-control");
  els.gallery = document.getElementById("gallery");
  document.querySelectorAll("#page-switch [data-page]").forEach((b) => b.addEventListener("click", () => setPage(b.dataset.page)));
  // 初期配置: 絞り込みと種一覧は開く（狭い画面では種一覧は閉じる）、凡例はたたんでおく
  layout = setupPanels({
    "panel-filter": { open: true },
    "panel-species": { open: false, openWide: true },
    "panel-legend": { open: false },
  });
  setupViewToggle();
  setupLightbox();
  setupShare();
  setSymbolMode(state.view.mode);
  setupChartsDialog(els.charts, document.getElementById("btn-charts"), () => renderCharts(els.charts, state.visible, state.icons, chartActions));

  const [geo, meta, icons] = await Promise.all([
    loadJson("data/observations.geojson"),
    loadJson("data/meta.json", null),
    loadIcons(),
  ]);
  state.features = geo.features;
  state.meta = meta;
  state.icons = icons;
  const urlMap = fromUrl.view.zoom != null;
  state.map = await createMap(document.getElementById("map"), icons, {
    basemap: state.view.basemap,
    ...(urlMap ? { center: [fromUrl.view.lng, fromUrl.view.lat], zoom: fromUrl.view.zoom } : {}),
  });
  setDisplayMode(state.map, state.view.mode);
  drawViewControl();
  // 共有リンクで地図の位置が指定されていれば、その位置のまま開く
  onFiltersChanged(state.filters, { fit: !urlMap, animate: false });
  setPage(state.view.page);
  state.map.on("moveend", () => { refreshSpeciesInView(els.species); syncUrl(); });
  // URL を手で書き換えたり、別の共有リンクを貼ったとき
  window.addEventListener("hashchange", () => {
    const next = decodeHash(location.hash);
    if (next.view.zoom != null) state.map.jumpTo({ center: [next.view.lng, next.view.lat], zoom: next.view.zoom });
    onFiltersChanged(next.filters, { fit: next.view.zoom == null });
    setPage(PAGES.includes(next.view.page) ? next.view.page : "map");
  });
  document.getElementById("loading").hidden = true;
}

main().catch((e) => {
  console.error(e);
  document.getElementById("loading").textContent = "データを読み込めませんでした。時間をおいて再読み込みしてください。";
});
