// パネル: 絞り込み・件数・種一覧・グラフ/表・凡例
/* global Chart */
import { FILTER_LEVELS, optionsFor, countByFiscalYear, speciesList, countByClass, UNCLASSIFIED } from "./model.js";
import { colorFor } from "./map.js";

const PROJECT_URL = "https://www.inaturalist.org/projects/biodiversity-of-rakuno-gakuen-university-hokkaido-japan";
const LEVEL_LABEL = { class: "綱", order: "目", family: "科", genus: "属", species: "種" };
const SPECIES_LIMIT = 200;
const TABLE_LIMIT = 500;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function symbolHtml(cls, icons) {
  const key = cls ?? UNCLASSIFIED;
  if (icons[key]) return `<span class="sym"><img src="${esc(icons[key])}" alt=""></span>`;
  return `<span class="sym"><span class="dot" style="background:${colorFor(key)}"></span></span>`;
}

function formatUpdated(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });
}

/**
 * 絞り込み・件数パネル。
 * state: { features, filters, meta }、visible: 絞り込み後の features、onChange(filters)
 */
export function renderFilterPanel(el, state, visible, onChange) {
  const f = state.filters;
  const cards = countByFiscalYear(visible)
    .map((c) => `<div class="card"><div class="label">${c.year}年度</div><div class="num">${c.count.toLocaleString()}</div></div>`)
    .join("");
  const selects = FILTER_LEVELS.map((lv) => {
    const opts = optionsFor(state.features, lv, f)
      .map((o) => `<option value="${esc(o.value)}" ${f[lv] === o.value ? "selected" : ""}>${esc(o.label)}（${o.count}）</option>`)
      .join("");
    return `<label class="field">${LEVEL_LABEL[lv]}を選ぶ
      <select data-level="${lv}"><option value="">すべて</option>${opts}</select></label>`;
  }).join("");

  const aboutOpen = el.querySelector("details.about")?.open ?? false;
  el.innerHTML = `
    <h1>酪農学園大学 生き物探し</h1>
    <details class="about" ${aboutOpen ? "open" : ""}>
      <summary>このページについて</summary>
      <p>酪農学園大学のキャンパスで見つかった生き物の記録を、地図で見られるページです。記録は市民科学プラットフォーム iNaturalist に投稿されたもので、毎日自動で更新されます。</p>
      <p><a href="${PROJECT_URL}" target="_blank" rel="noopener">iNaturalist のプロジェクトページ</a>から、どなたでも観察記録を投稿して参加できます。</p>
      <p>2025年度の調査の一部は Survey123 で記録しており、このページには含まれていません。</p>
      <p>クレジット: 観測・写真は iNaturalist の各観測者（写真ごとに表示しているライセンスに従います）／アイコンは <a href="https://github.com/ShukiSAKAI/rakuno-ikimono-map/blob/main/docs/icons/CREDITS.md" target="_blank" rel="noopener">PhyloPic の各作者</a>／背景地図は地理院タイル／<a href="https://github.com/ShukiSAKAI/rakuno-ikimono-map" target="_blank" rel="noopener">ソースコード</a>（MIT License）</p>
    </details>
    <div class="cards">
      <div class="card total"><div class="label">表示中</div><div class="num">${visible.length.toLocaleString()}</div></div>
      ${cards}
    </div>
    ${selects}
    <div class="dates">
      <label class="field">開始日<input type="date" data-date="dateFrom" value="${esc(f.dateFrom ?? "")}"></label>
      <label class="field">終了日<input type="date" data-date="dateTo" value="${esc(f.dateTo ?? "")}"></label>
    </div>
    <button type="button" class="reset">絞り込みをリセット</button>
    <div class="updated">${state.meta ? `データ更新: ${esc(formatUpdated(state.meta.updated_at))}` : ""}</div>`;

  el.querySelectorAll("select[data-level]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const lv = sel.dataset.level;
      const next = { ...state.filters, [lv]: sel.value || null };
      // 上位を変えたら下位はリセット
      for (const lower of FILTER_LEVELS.slice(FILTER_LEVELS.indexOf(lv) + 1)) next[lower] = null;
      onChange(next);
    });
  });
  el.querySelectorAll("input[data-date]").forEach((inp) => {
    inp.addEventListener("change", () => onChange({ ...state.filters, [inp.dataset.date]: inp.value || null }));
  });
  el.querySelector(".reset").addEventListener("click", () => onChange(Object.fromEntries(Object.keys(state.filters).map((k) => [k, null]))));
}

/** 種一覧パネル。検索語は再描画しても保持する。 */
export function renderSpeciesPanel(el, visible, icons, onPick) {
  let input = el.querySelector("input.search");
  if (!input) {
    el.innerHTML = `<input class="search" type="search" placeholder="🔍 和名・学名で検索" aria-label="種を検索"><ul class="species-list"></ul><div class="more"></div>`;
    input = el.querySelector("input.search");
    input.addEventListener("input", () => drawList());
  }
  const ul = el.querySelector("ul");
  const more = el.querySelector(".more");
  function drawList() {
    const list = speciesList(visible, input.value);
    ul.innerHTML = list.slice(0, SPECIES_LIMIT).map((s) => `
      <li tabindex="0" data-sci="${esc(s.scientific_name)}">
        ${symbolHtml(s.class_scientific, icons)}
        <div class="names"><div class="jp">${esc(s.common_name || s.scientific_name)}</div><div class="sci">${esc(s.scientific_name)}</div></div>
        <span class="cnt">${s.count}</span>
      </li>`).join("");
    more.textContent = list.length > SPECIES_LIMIT ? `ほか ${list.length - SPECIES_LIMIT} 種（検索で絞り込めます）` : `${list.length} 種`;
    ul.querySelectorAll("li").forEach((li) => {
      const pick = () => onPick(li.dataset.sci);
      li.addEventListener("click", pick);
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") pick(); });
    });
  }
  drawList();
}

/** 凡例: 表示中の綱だけ */
export function renderLegend(el, visible, icons) {
  const rows = countByClass(visible);
  el.innerHTML = rows.map((r) => `<div>${symbolHtml(r.key, icons)}<span>${esc(r.label)}</span></div>`).join("");
  el.hidden = rows.length === 0;
}

let pieChart = null;

/** グラフ/表ダイアログの中身 */
export function renderCharts(dialogEl, visible) {
  const rows = countByClass(visible);
  const canvas = dialogEl.querySelector("#pie");
  const data = {
    labels: rows.map((r) => `${r.label}（${r.count}）`),
    datasets: [{ data: rows.map((r) => r.count), backgroundColor: rows.map((r) => colorFor(r.key)), borderColor: "#fff" }],
  };
  if (pieChart) {
    pieChart.data = data;
    pieChart.update();
  } else {
    pieChart = new Chart(canvas, { type: "pie", data, options: { plugins: { legend: { position: "right" } }, animation: false } });
  }

  const sorted = [...visible].sort((a, b) => (b.properties.observed_on ?? "").localeCompare(a.properties.observed_on ?? ""));
  const body = sorted.slice(0, TABLE_LIMIT).map(({ properties: p }) => `<tr>
      <td>${esc(p.common_name ?? "")}</td><td class="sci">${esc(p.scientific_name ?? "")}</td>
      <td>${esc(p.class_common ?? p.class_scientific ?? UNCLASSIFIED)}</td><td>${esc(p.family_common ?? p.family_scientific ?? "")}</td>
      <td>${esc(p.observed_on ?? "")}</td>
      <td>${p.observation_url ? `<a href="${esc(p.observation_url)}" target="_blank" rel="noopener">見る</a>` : ""}</td></tr>`).join("");
  const note = sorted.length > TABLE_LIMIT
    ? `<p class="more">新しい順に ${TABLE_LIMIT} 件を表示しています（全 ${sorted.length} 件）。<a href="${PROJECT_URL}" target="_blank" rel="noopener">iNaturalist で全件を見る</a></p>`
    : "";
  dialogEl.querySelector(".table-wrap").innerHTML = `<table>
      <thead><tr><th>和名</th><th>学名</th><th>綱</th><th>科</th><th>観測日</th><th>iNaturalist</th></tr></thead>
      <tbody>${body}</tbody></table>${note}`;
}

/** パネル開閉。スマホ幅では同時に 1 つだけ開く */
export function setupPanelToggles() {
  const panels = [...document.querySelectorAll(".panel")];
  const mobile = window.matchMedia("(max-width: 640px)");
  const set = (panel, open) => {
    panel.classList.toggle("collapsed", !open);
    panel.querySelector(".panel-toggle").setAttribute("aria-expanded", String(open));
  };
  if (mobile.matches) panels.forEach((p) => set(p, false));
  panels.forEach((panel) => {
    panel.querySelector(".panel-toggle").addEventListener("click", () => {
      const open = panel.classList.contains("collapsed");
      if (open && mobile.matches) panels.forEach((p) => p !== panel && set(p, false));
      set(panel, open);
    });
  });
}

export function setupChartsDialog(dialogEl, openBtn, onOpen) {
  openBtn.addEventListener("click", () => { dialogEl.showModal(); onOpen(); });
  dialogEl.querySelector(".close").addEventListener("click", () => dialogEl.close());
  dialogEl.addEventListener("click", (e) => { if (e.target === dialogEl) dialogEl.close(); });
  dialogEl.querySelectorAll("[role=tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      dialogEl.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      dialogEl.querySelectorAll(".tab-pane").forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
    });
  });
}

