// 「背景・表示」メニュー: 背景の切り替え・建物の名前・記録のまとめ方（閲覧する人が自分用に変えられる）
import { BASEMAPS, DEFAULT_BASEMAP } from "./map.js";
import { MAP_SETTINGS } from "./map-settings.js";
import { esc } from "./sidebar.js";

const PREF_KEY = "ikimono-map-view";

/** このブラウザに記憶した表示の設定 { basemap, names, labels, pointsFromZoom, clusterRadius, labelsFromZoom } */
export function loadViewPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
    return p && typeof p === "object" ? p : {};
  } catch {
    return {};
  }
}
function saveViewPrefs(map) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ basemap: map.basemap(), names: map.buildingNames(), labels: map.speciesLabels(), ...map.clusterSettings() }));
  } catch { /* 保存できなくても動作は続ける */ }
}

/**
 * panel: メニューの要素、button: 開閉ボタン、map: createMap の地図
 * onBasemap(id): 背景を変えたとき（共有リンクの更新用）
 * ページのアドレスに ?tune を付けると、map-settings.js に書く値とコピーボタンを出す（サイト管理用）
 */
export function setupViewMenu(panel, button, map, { onBasemap } = {}) {
  const tune = new URLSearchParams(location.search).has("tune");
  panel.innerHTML = `
    <h2 id="view-title">背景・表示</h2>
    <div class="vh" id="vh-bm">背景</div>
    <div class="bm" role="group" aria-labelledby="vh-bm">${BASEMAPS.map((b) => `
      <button type="button" data-bm="${b.id}" aria-pressed="false">
        <span class="sw" style="background-image:${b.thumb ? `url('${esc(b.thumb)}')` : b.swatch}" aria-hidden="true"></span>${esc(b.label)}</button>`).join("")}
    </div>
    <label class="toggle"><input type="checkbox" data-names><span class="knob" aria-hidden="true"></span>建物の名前を表示する</label>
    <div class="vh">記録のまとめ方</div>
    <label class="vl" for="v-zoom">点で表示し始めるズーム <output class="num" data-o-zoom for="v-zoom"></output></label>
    <input id="v-zoom" type="range" min="14" max="19" step="0.1" data-zoom>
    <div class="ends" aria-hidden="true"><span>広い範囲から点で</span><span>近づいてから点で</span></div>
    <button type="button" class="here" data-here></button>
    <label class="vl" for="v-radius">まとめる距離 <output class="num" data-o-radius for="v-radius"></output></label>
    <input id="v-radius" type="range" min="16" max="80" step="2" data-radius>
    <div class="ends" aria-hidden="true"><span>こまかく分ける</span><span>大きくまとめる</span></div>
    <div class="vh">種の名前</div>
    <label class="toggle"><input type="checkbox" data-labels><span class="knob" aria-hidden="true"></span>点の下に種の名前を表示する</label>
    <div data-label-opts>
      <label class="vl" for="v-label">名前を表示し始めるズーム <output class="num" data-o-label for="v-label"></output></label>
      <input id="v-label" type="range" min="14" max="21" step="0.1" data-label>
      <div class="ends" aria-hidden="true"><span>広い範囲から名前を</span><span>近づいてから名前を</span></div>
      <button type="button" class="here" data-label-here></button>
    </div>
    <button type="button" class="link" data-reset>最初の設定にもどす</button>
    ${tune ? `<div class="admin">
      <div class="vh">管理用：map-settings.js に書く値</div>
      <div class="code"><code data-code></code><button type="button" data-copy>コピー</button></div>
    </div>` : ""}`;

  const $ = (s) => panel.querySelector(s);
  const zoomInput = $("[data-zoom]");
  const radiusInput = $("[data-radius]");
  const names = $("[data-names]");
  const labels = $("[data-labels]");
  const labelInput = $("[data-label]");

  const drawHere = () => {
    const z = map.getZoom().toFixed(1);
    $("[data-here]").textContent = `いまの広さから点にする（ズーム ${z}）`;
    $("[data-label-here]").textContent = `いまの広さから名前を出す（ズーム ${z}）`;
  };
  function draw() {
    const s = map.clusterSettings();
    panel.querySelectorAll("[data-bm]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bm === map.basemap())));
    names.checked = map.buildingNames();
    labels.checked = map.speciesLabels();
    $("[data-label-opts]").hidden = !labels.checked;
    labelInput.value = s.labelsFromZoom;
    $("[data-o-label]").textContent = s.labelsFromZoom.toFixed(1);
    zoomInput.value = s.pointsFromZoom;
    radiusInput.value = s.clusterRadius;
    $("[data-o-zoom]").textContent = s.pointsFromZoom.toFixed(1);
    $("[data-o-radius]").textContent = `${s.clusterRadius}px`;
    const code = $("[data-code]");
    if (code) code.textContent = `pointsFromZoom: ${s.pointsFromZoom.toFixed(1)},\nclusterRadius: ${s.clusterRadius},\nlabelsFromZoom: ${s.labelsFromZoom.toFixed(1)},`;
    drawHere();
  }

  // つまみを動かしている間は、描き直しを 1 コマに 1 回まで
  let pending = null;
  const apply = (s) => {
    const first = !pending;
    pending = { ...pending, ...s };
    if (!first) return;
    requestAnimationFrame(() => {
      map.setClusterSettings(pending);
      pending = null;
      saveViewPrefs(map);
      draw();
    });
  };
  const setBasemap = (id) => { map.setBasemap(id); saveViewPrefs(map); draw(); onBasemap?.(id); };

  zoomInput.addEventListener("input", () => apply({ pointsFromZoom: Math.round(Number(zoomInput.value) * 10) / 10 }));
  radiusInput.addEventListener("input", () => apply({ clusterRadius: Number(radiusInput.value) }));
  $("[data-here]").addEventListener("click", () => apply({ pointsFromZoom: Math.min(19, Math.max(14, Math.round(map.getZoom() * 10) / 10)) }));
  names.addEventListener("change", () => { map.setBuildingNames(names.checked); saveViewPrefs(map); });
  labels.addEventListener("change", () => { map.setSpeciesLabels(labels.checked); saveViewPrefs(map); draw(); });
  const round = (v) => Math.min(21, Math.max(14, Math.round(v * 10) / 10));
  labelInput.addEventListener("input", () => apply({ labelsFromZoom: round(Number(labelInput.value)) }));
  $("[data-label-here]").addEventListener("click", () => apply({ labelsFromZoom: round(map.getZoom()) }));
  $("[data-reset]").addEventListener("click", () => {
    map.setBuildingNames(true);
    map.setSpeciesLabels(true);
    setBasemap(DEFAULT_BASEMAP);
    apply({ ...MAP_SETTINGS });
  });
  panel.querySelectorAll("[data-bm]").forEach((b) => b.addEventListener("click", () => setBasemap(b.dataset.bm)));
  $("[data-copy]")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText($("[data-code]").textContent);
      btn.textContent = "コピーしました";
    } catch {
      btn.textContent = "コピーできません";
    }
    setTimeout(() => { btn.textContent = "コピー"; }, 1500);
  });

  const toggle = (open = panel.hidden) => {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) draw();
  };
  button.addEventListener("click", () => toggle());
  document.addEventListener("pointerdown", (e) => {
    if (!panel.hidden && !e.target.closest("#view-control, #btn-view")) toggle(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) { toggle(false); button.focus(); }
  });
  map.on("zoom", () => { if (!panel.hidden) drawHere(); });
  return { close: () => toggle(false), redraw: () => { if (!panel.hidden) draw(); } };
}
