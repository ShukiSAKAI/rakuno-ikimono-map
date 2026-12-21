// 起動と状態管理
import { applyFilters, withinBounds, photoSiblings, encodeHash, decodeHash, searchIndex } from "./model.js";
import { createMap, fitTo, showObservation, isBasemap, DEFAULT_BASEMAP } from "./map.js";
import { createSidebar } from "./sidebar.js";
import { setupViewMenu, loadViewPrefs } from "./viewmenu.js";
import { renderGallery } from "./gallery.js";
import { renderCharts, setupChartsDialog, openLightbox } from "./panels.js";

const PAGES = ["map", "gallery", "zukan"];
const MOBILE = window.matchMedia("(max-width: 700px)");
/** サイドバーの幅＋余白（style.css の --sbw と left に合わせる） */
const SIDEBAR_SPACE = 340 + 14;
const SHEET_PEEK = 140;

// 共有リンク（URL の # 以降）で指定された表示を、保存済みの設定より優先する
const fromUrl = decodeHash(location.hash);
const prefs = loadViewPrefs();

export const state = {
  features: [], filters: fromUrl.filters, meta: null, map: null, visible: [], base: [],
  page: PAGES.includes(fromUrl.view.page) ? fromUrl.view.page : "map",
};

const els = {};
let sidebar = null;

/** サイドバー（スマホではシート）で隠れる地図の部分 */
function coveredPadding() {
  return MOBILE.matches ? { top: 50, right: 40, bottom: SHEET_PEEK } : { left: SIDEBAR_SPACE };
}

/** いまの表示を URL に反映する（履歴は増やさない） */
function syncUrl() {
  if (!state.map) return;
  const c = state.map.getCenter();
  const hash = encodeHash({
    filters: state.filters,
    view: { zoom: state.map.getZoom(), lat: c.lat, lng: c.lng, basemap: state.map.basemap(), page: state.page },
  });
  history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
}

function showToast(html) {
  const t = els.toast;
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

/** いま地図に映っている（サイドバーに隠れていない）範囲の記録 */
function featuresInView(list = state.base) {
  const map = state.map;
  const w = map.getContainer().clientWidth;
  const h = map.getContainer().clientHeight;
  const pad = coveredPadding();
  const nw = map.unproject([pad.left ?? 0, pad.top ?? 0]);
  const se = map.unproject([w - (pad.right ?? 0), h - (pad.bottom ?? 0)]);
  return withinBounds(list, { west: nw.lng, south: se.lat, east: se.lng, north: nw.lat });
}

const chartActions = {
  onPickClass: (kind) => {
    els.charts.close();
    const same = state.filters.class?.length === 1 && state.filters.class[0] === kind;
    onFiltersChanged({ ...state.filters, class: same ? null : [kind] });
  },
  onToggleSpecies: (sci) => {
    els.charts.close();
    const cur = state.filters.species ?? [];
    onFiltersChanged({ ...state.filters, species: cur.includes(sci) ? cur : [...cur, sci] });
  },
};

export function onFiltersChanged(filters, { fit = true, animate = true } = {}) {
  state.filters = filters;
  state.visible = applyFilters(state.features, filters);
  // 種の一覧には、種の選択以外の条件で絞った候補を出す（選んでいない種も追加で選べるように）
  state.base = filters.species ? applyFilters(state.features, { ...filters, species: null }) : state.visible;
  state.map.setObservations(state.visible);
  if (fit) fitTo(state.map, state.visible, { animate, padding: coveredPadding() });
  sidebar.render(state);
  if (els.charts.open) renderCharts(els.charts, state.visible, chartActions);
  if (state.page !== "map") drawGallery();
  syncUrl(); // 地図が動くときは moveend でもう一度反映される
  return state.visible;
}

/** 拡大表示から地図へ: その観測の場所へ移動してポップアップを開く */
function locate(props) {
  const ft = state.features.find((f) => f.properties.obs_id === props.obs_id);
  if (!ft) return;
  setPage("map");
  showObservation(state.map, ft, coveredPadding());
}

function openPhotos(list, index, label) {
  openLightbox(els.lightbox, list, index, { label, onLocate: locate });
}

const galleryActions = {
  onOpen: openPhotos,
  onShowOnMap: (sci) => {
    setPage("map");
    onFiltersChanged({ ...state.filters, species: [sci] });
  },
};

function drawGallery() {
  renderGallery(els.gallery, state.page, state.visible, galleryActions);
}

/** 地図 / 写真 / 図鑑 の切り替え */
function setPage(page) {
  const changed = state.page !== page;
  state.page = page;
  document.body.dataset.page = page;
  els.gallery.hidden = page === "map";
  document.querySelectorAll("#page-switch [data-page]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.page === page)));
  if (page !== "map") {
    drawGallery();
    if (changed) els.gallery.scrollTop = 0;
  }
  syncUrl();
}

/** ポップアップ・表の写真を押したら拡大表示（同じ種の写真を前後に送れる） */
function setupLightbox() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-zoom-obs]");
    if (!btn) return;
    const id = Number(btn.dataset.zoomObs);
    const ft = state.features.find((f) => f.properties.obs_id === id);
    if (!ft) return;
    const list = photoSiblings(state.visible.length ? state.visible : state.features, ft.properties);
    const all = list.some((p) => p.obs_id === id) ? list : [ft.properties];
    openLightbox(els.lightbox, all, all.findIndex((p) => p.obs_id === id), { onLocate: locate });
  });
}

function setupAbout() {
  const dlg = document.getElementById("about");
  dlg.querySelector(".close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return () => dlg.showModal();
}

async function main() {
  els.charts = document.getElementById("charts");
  els.gallery = document.getElementById("gallery");
  els.lightbox = document.getElementById("lightbox");
  els.toast = document.getElementById("toast");
  document.querySelectorAll("#page-switch [data-page]").forEach((b) => b.addEventListener("click", () => setPage(b.dataset.page)));
  setupLightbox();
  setupShare();
  const openAbout = setupAbout();
  setupChartsDialog(els.charts, document.getElementById("btn-charts"), () => renderCharts(els.charts, state.visible, chartActions));

  const [geo, meta] = await Promise.all([loadJson("data/observations.geojson"), loadJson("data/meta.json", null)]);
  state.features = geo.features;
  state.meta = meta;

  const urlMap = fromUrl.view.zoom != null;
  const basemap = [fromUrl.view.basemap, prefs.basemap].find(isBasemap) ?? DEFAULT_BASEMAP;
  const settings = {};
  if (Number.isFinite(prefs.pointsFromZoom)) settings.pointsFromZoom = prefs.pointsFromZoom;
  if (Number.isFinite(prefs.clusterRadius)) settings.clusterRadius = prefs.clusterRadius;
  if (Number.isFinite(prefs.labelsFromZoom)) settings.labelsFromZoom = prefs.labelsFromZoom;
  state.map = await createMap(document.getElementById("map"), {
    basemap, names: prefs.names ?? true, labels: prefs.labels ?? true, settings,
    ...(urlMap ? { center: [fromUrl.view.lng, fromUrl.view.lat], zoom: fromUrl.view.zoom } : {}),
  });
  setupViewMenu(document.getElementById("view-control"), document.getElementById("btn-view"), state.map, { onBasemap: syncUrl });

  const years = [...new Set(state.features.map((f) => f.properties.fiscal_year))].filter((y) => y != null).sort((a, b) => a - b);
  sidebar = createSidebar(document.getElementById("sidebar"), {
    features: state.features, index: searchIndex(state.features), years, meta,
    onChange: (f, opts) => onFiltersChanged(f, opts), inView: featuresInView, onAbout: openAbout,
  });

  // 共有リンクで地図の位置が指定されていれば、その位置のまま開く
  onFiltersChanged(state.filters, { fit: !urlMap, animate: false });
  setPage(state.page);
  state.map.on("moveend", () => { sidebar.refreshInView(); syncUrl(); });
  // URL を手で書き換えたり、別の共有リンクを貼ったとき
  window.addEventListener("hashchange", () => {
    const next = decodeHash(location.hash);
    if (next.view.zoom != null) state.map.jumpTo({ center: [next.view.lng, next.view.lat], zoom: next.view.zoom });
    if (isBasemap(next.view.basemap)) state.map.setBasemap(next.view.basemap);
    onFiltersChanged(next.filters, { fit: next.view.zoom == null });
    setPage(PAGES.includes(next.view.page) ? next.view.page : "map");
  });
  document.getElementById("loading").hidden = true;
}

main().catch((e) => {
  console.error(e);
  document.getElementById("loading").textContent = "データを読み込めませんでした。時間をおいて再読み込みしてください。";
});

