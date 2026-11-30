// パネル: 絞り込み・件数・選択中の条件・種一覧・グラフ/表・凡例・表示切替
import {
  FILTER_LEVELS, optionsFor, countByFiscalYear, speciesList, countByClass, countByMonth, summaryStats, toCsv, thumbUrl,
  activeFilterCount, largeUrl, popupModel, UNCLASSIFIED,
} from "./model.js";
import { colorFor, BASEMAPS } from "./map.js";

const PROJECT_URL = "https://www.inaturalist.org/projects/biodiversity-of-rakuno-gakuen-university-hokkaido-japan";
const LEVEL_LABEL = { class: "綱", order: "目", family: "科", genus: "属", species: "種" };
const SELECT_LEVELS = FILTER_LEVELS.filter((lv) => lv !== "species");
const SPECIES_LIMIT = 200;
const TABLE_LIMIT = 500;
const TOP_SPECIES = 10;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

let symbolMode = "icon";
/** 一覧や凡例の記号を、地図のマーカー表示（アイコン/丸/写真）に合わせる */
export function setSymbolMode(mode) { symbolMode = mode; }

export function symbolHtml(cls, icons) {
  const key = cls ?? UNCLASSIFIED;
  if (symbolMode === "icon" && icons[key]) return `<span class="sym"><img src="${esc(icons[key])}" alt=""></span>`;
  return `<span class="sym"><span class="dot" style="background:${colorFor(key)}"></span></span>`;
}

function formatUpdated(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });
}

/** 下位の分類（種を含む）をリセットした絞り込みを返す */
function withLevel(filters, level, value) {
  const next = { ...filters, [level]: value };
  for (const lower of FILTER_LEVELS.slice(FILTER_LEVELS.indexOf(level) + 1)) next[lower] = null;
  return next;
}

export function emptyFilters(filters) {
  return Object.fromEntries(Object.keys(filters).map((k) => [k, null]));
}

/**
 * 絞り込み・件数パネル。
 * state: { features, filters, meta }、visible: 絞り込み後の features、onChange(filters)
 */
export function renderFilterPanel(el, state, visible, onChange) {
  const f = state.filters;
  const years = countByFiscalYear(visible)
    .map((c) => `<div class="year"><span class="label">${c.year}年度</span><span class="num">${c.count.toLocaleString()}</span></div>`)
    .join("");
  const selects = SELECT_LEVELS.map((lv) => {
    const opts = optionsFor(state.features, lv, f)
      .map((o) => `<option value="${esc(o.value)}" ${f[lv] === o.value ? "selected" : ""}>${esc(o.label)}（${o.count}）</option>`)
      .join("");
    return `<label class="field"><span>${LEVEL_LABEL[lv]}</span>
      <select data-level="${lv}"><option value="">すべて</option>${opts}</select></label>`;
  }).join("");

  const aboutOpen = el.querySelector("details.about")?.open ?? false;
  const active = activeFilterCount(f);
  el.innerHTML = `
    <h1>酪農学園大学<br>生き物探しマップ</h1>
    <div class="total"><span class="num">${visible.length.toLocaleString()}</span><span class="unit">件を表示中</span></div>
    <div class="years">${years}</div>
    <div class="fields">${selects}</div>
    <div class="dates">
      <label class="field"><span>開始日</span><input type="date" data-date="dateFrom" value="${esc(f.dateFrom ?? "")}"></label>
      <label class="field"><span>終了日</span><input type="date" data-date="dateTo" value="${esc(f.dateTo ?? "")}"></label>
    </div>
    <button type="button" class="btn-reset" ${active ? "" : "disabled"}>絞り込みと選択をすべて解除</button>
    <details class="about" ${aboutOpen ? "open" : ""}>
      <summary>このページについて</summary>
      <p>酪農学園大学のキャンパスで見つかった生き物の記録を、地図で見られるページです。記録は市民科学プラットフォーム iNaturalist に投稿されたもので、毎日自動で更新されます。</p>
      <p><a href="${PROJECT_URL}" target="_blank" rel="noopener">iNaturalist のプロジェクトページ</a>から、どなたでも観察記録を投稿して参加できます。</p>
      <p>2025年度の調査の一部は Survey123 で記録しており、このページには含まれていません。</p>
      <p>クレジット: 観測・写真は iNaturalist の各観測者（写真ごとに表示しているライセンスに従います）／アイコンは <a href="https://github.com/ShukiSAKAI/rakuno-ikimono-map/blob/main/docs/icons/CREDITS.md" target="_blank" rel="noopener">PhyloPic の各作者</a>／背景地図は OpenStreetMap・地理院タイル／<a href="https://github.com/ShukiSAKAI/rakuno-ikimono-map" target="_blank" rel="noopener">ソースコード</a>（MIT License）</p>
    </details>
    <div class="updated">${state.meta ? `データ更新 ${esc(formatUpdated(state.meta.updated_at))}` : ""}</div>`;

  el.querySelectorAll("select[data-level]").forEach((sel) => {
    sel.addEventListener("change", () => onChange(withLevel(state.filters, sel.dataset.level, sel.value || null)));
  });
  el.querySelectorAll("input[data-date]").forEach((inp) => {
    inp.addEventListener("change", () => onChange({ ...state.filters, [inp.dataset.date]: inp.value || null }));
  });
  el.querySelector(".btn-reset").addEventListener("click", () => onChange(emptyFilters(state.filters)));
}

/** 地図上部: いま効いている条件をチップで並べ、1 つずつ／まとめて外せるようにする */
export function renderActiveBar(el, state, onChange) {
  const f = state.filters;
  const chips = [];
  const labelOf = (lv, value) => optionsFor(state.features, lv, { ...f, [lv]: value }).find((o) => o.value === value)?.label ?? value;
  for (const lv of SELECT_LEVELS) {
    if (f[lv] != null) chips.push({ text: `${LEVEL_LABEL[lv]}: ${labelOf(lv, f[lv])}`, next: () => withLevel(f, lv, null) });
  }
  const names = new Map(state.features.map((ft) => [ft.properties.scientific_name, ft.properties.common_name]));
  for (const sci of f.species ?? []) {
    const rest = f.species.filter((s) => s !== sci);
    chips.push({ text: names.get(sci) || sci, sci, next: () => ({ ...f, species: rest.length ? rest : null }) });
  }
  if (f.dateFrom || f.dateTo) {
    chips.push({ text: `期間: ${f.dateFrom ?? "…"} 〜 ${f.dateTo ?? "…"}`, next: () => ({ ...f, dateFrom: null, dateTo: null }) });
  }
  el.hidden = chips.length === 0;
  if (!chips.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<ul class="chips">${chips.map((c, i) => `
      <li class="chip ${c.sci ? "chip-species" : ""}"><span>${esc(c.text)}</span>
        <button type="button" data-i="${i}" aria-label="${esc(c.text)} を外す">✕</button></li>`).join("")}
    </ul>${chips.length > 1 ? '<button type="button" class="clear-all">すべて解除</button>' : ""}`;
  el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => onChange(chips[Number(b.dataset.i)].next())));
  el.querySelector(".clear-all")?.addEventListener("click", () => onChange(emptyFilters(f)));
}

/**
 * 種一覧パネル。複数選択できる。検索語とタブは再描画しても保持する。
 * opts.base: 種以外の条件で絞った features（選択していない種も候補に出すため）
 * opts.inView(): base のうち、いま地図に映っている範囲の features
 */
export function renderSpeciesPanel(el, { base, inView, selected, icons, onToggle, onClear }) {
  let input = el.querySelector("input.search");
  if (!input) {
    el.innerHTML = `
      <div class="species-head">
        <div class="seg scope" role="tablist" aria-label="一覧の範囲">
          <button type="button" role="tab" data-scope="all" aria-selected="true">絞り込み結果</button>
          <button type="button" role="tab" data-scope="view" aria-selected="false">地図に映っている種</button>
        </div>
        <input class="search" type="search" placeholder="和名・学名で検索" aria-label="種を検索">
        <div class="species-meta"><span class="count" aria-live="polite"></span><button type="button" class="link clear-species" hidden>選択を解除</button></div>
      </div>
      <ul class="species-list" role="listbox" aria-multiselectable="true" aria-label="種一覧（クリックで複数選択）"></ul>
      <div class="more"></div>`;
    el._scope = "all";
    input = el.querySelector("input.search");
    input.addEventListener("input", () => el._draw());
    el.querySelector(".clear-species").addEventListener("click", () => el._onClear());
    el.querySelectorAll("[data-scope]").forEach((b) => b.addEventListener("click", () => {
      el._scope = b.dataset.scope;
      el.querySelectorAll("[data-scope]").forEach((t) => t.setAttribute("aria-selected", String(t === b)));
      el._draw();
    }));
  }
  el._onClear = onClear;
  const ul = el.querySelector("ul");
  const more = el.querySelector(".more");
  const sel = new Set(selected ?? []);
  el._draw = () => {
    const view = el._scope === "view";
    const all = speciesList(view ? inView() : base, input.value);
    // 選択中の種を先頭に
    const list = [...all.filter((s) => sel.has(s.scientific_name)), ...all.filter((s) => !sel.has(s.scientific_name))];
    ul.innerHTML = list.slice(0, SPECIES_LIMIT).map((s) => {
      const on = sel.has(s.scientific_name);
      return `<li role="option" tabindex="0" aria-selected="${on}" data-sci="${esc(s.scientific_name)}">
        <span class="check" aria-hidden="true"></span>
        ${symbolHtml(s.class_scientific, icons)}
        <div class="names"><div class="jp">${esc(s.common_name || s.scientific_name)}</div><div class="sci">${esc(s.scientific_name)}</div></div>
        <span class="cnt">${s.count}</span>
      </li>`;
    }).join("");
    const label = view ? `地図の範囲に ${all.length} 種` : `${all.length} 種`;
    el.querySelector(".count").textContent = sel.size ? `${label}／${sel.size} 種を選択中` : `${label}（クリックで選択）`;
    el.querySelector(".clear-species").hidden = sel.size === 0;
    more.textContent = list.length > SPECIES_LIMIT ? `ほか ${list.length - SPECIES_LIMIT} 種（検索で絞り込めます）`
      : view && !list.length ? "地図の範囲に記録がありません。地図を動かすか縮小してください。" : "";
    ul.querySelectorAll("li").forEach((li) => {
      const pick = () => onToggle(li.dataset.sci, { fromView: view });
      li.addEventListener("click", pick);
      li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  };
  el._draw();
}

/** 地図を動かしたとき「地図に映っている種」タブだけ描き直す */
export function refreshSpeciesInView(el) {
  if (el._scope === "view") el._draw?.();
}

/** 凡例: 表示中の綱だけ。行をクリックするとその綱で絞り込み（もう一度で解除） */
export function renderLegend(el, visible, icons, activeClass, onPick) {
  const rows = countByClass(visible);
  el.innerHTML = rows.length
    ? `<ul class="legend-list">${rows.map((r) => `<li><button type="button" data-class="${esc(r.key)}" aria-pressed="${activeClass === r.key}">
        ${symbolHtml(r.key, icons)}<span class="lg-label">${esc(r.label)}</span><span class="lg-count">${r.count.toLocaleString()}</span></button></li>`).join("")}</ul>
       <p class="hint">クリックでその綱だけ表示（もう一度で解除）</p>`
    : `<p class="hint">表示中の記録はありません</p>`;
  el.querySelectorAll("[data-class]").forEach((b) => b.addEventListener("click", () => onPick(b.dataset.class)));
}

const MODES = [
  { id: "icon", label: "アイコン" },
  { id: "dot", label: "丸" },
  { id: "photo", label: "写真" },
];

/** 背景地図・マーカーの表示・パネル配置 */
export function renderViewControl(el, { basemap, mode }, { onBasemap, onMode, onResetLayout }) {
  el.innerHTML = `
    <div class="vc-group">
      <span class="vc-title" id="vc-mode">マーカー</span>
      <div class="seg seg-3" role="radiogroup" aria-labelledby="vc-mode">${MODES.map((m) => `
        <button type="button" role="radio" data-mode="${m.id}" aria-checked="${mode === m.id}">
          <span class="mode-ico mode-${m.id}" aria-hidden="true"></span>${m.label}</button>`).join("")}
      </div>
    </div>
    <div class="vc-group">
      <span class="vc-title" id="vc-bm">背景地図</span>
      <div class="bm-list" role="radiogroup" aria-labelledby="vc-bm">${BASEMAPS.map((b) => `
        <button type="button" role="radio" data-bm="${b.id}" aria-checked="${b.id === basemap}">
          <span class="bm-thumb bm-${b.id}" aria-hidden="true"></span>${esc(b.label)}</button>`).join("")}
      </div>
    </div>
    <div class="vc-group vc-foot">
      <button type="button" class="link reset-layout">パネルの位置と開閉を元に戻す</button>
    </div>`;
  el.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => onMode(b.dataset.mode)));
  el.querySelectorAll("[data-bm]").forEach((b) => b.addEventListener("click", () => onBasemap(b.dataset.bm)));
  el.querySelector(".reset-layout").addEventListener("click", onResetLayout);
}

// ---- 写真の拡大表示 --------------------------------------------------------

/**
 * list: 前後に送る観測 props の配列、index: 最初に出す位置
 * opts.label: 枚数表示の見出し、opts.onLocate(props): 「地図でこの場所を見る」を押したとき
 */
export function openLightbox(dlg, list, index, { label = "同じ種の写真", onLocate } = {}) {
  let i = Math.max(0, index);
  const img = dlg.querySelector("img");
  const cap = dlg.querySelector("figcaption");
  const prev = dlg.querySelector(".lb-prev");
  const next = dlg.querySelector(".lb-next");
  const show = () => {
    const p = list[i];
    const m = popupModel(p);
    img.classList.add("loading");
    img.onload = () => img.classList.remove("loading");
    img.src = largeUrl(p.photo_url);
    img.alt = `${m.title}の写真`;
    cap.innerHTML = `
      <div class="lb-title">${esc(m.title)}${m.subtitle ? ` <span class="sci">${esc(m.subtitle)}</span>` : ""}</div>
      <div class="lb-meta">観測日 ${esc(m.date)}${m.photo ? `／${esc(m.photo.credit)}` : ""}${m.link ? `／<a href="${esc(m.link)}" target="_blank" rel="noopener">iNaturalist で見る</a>` : ""}</div>
      ${list.length > 1 ? `<div class="lb-count">${esc(label)} ${i + 1} / ${list.length}（← → キーで切り替え）</div>` : ""}
      ${onLocate ? `<button type="button" class="lb-locate">地図でこの場所を見る</button>` : ""}`;
    cap.querySelector(".lb-locate")?.addEventListener("click", () => { dlg.close(); onLocate(p); });
    prev.hidden = next.hidden = list.length < 2;
  };
  const step = (d) => { i = (i + d + list.length) % list.length; show(); };
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  dlg.onkeydown = (e) => {
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  };
  dlg.querySelector(".lb-close").onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg || e.target.classList.contains("lb-stage")) dlg.close(); };
  show();
  if (!dlg.open) dlg.showModal();
}

// ---- グラフ / 表 ----------------------------------------------------------

const tip = { el: null };
function tooltip() {
  if (!tip.el) {
    tip.el = document.createElement("div");
    tip.el.className = "chart-tip";
    tip.el.hidden = true;
    document.body.append(tip.el);
  }
  return tip.el;
}
function bindTips(root) {
  root.querySelectorAll("[data-tip]").forEach((node) => {
    const show = (x, y) => {
      const t = tooltip();
      t.innerHTML = node.dataset.tip;
      t.hidden = false;
      const r = t.getBoundingClientRect();
      t.style.left = `${Math.min(x + 14, window.innerWidth - r.width - 8)}px`;
      t.style.top = `${Math.max(8, y - r.height - 10)}px`;
    };
    node.addEventListener("pointermove", (e) => show(e.clientX, e.clientY));
    node.addEventListener("focus", () => { const r = node.getBoundingClientRect(); show(r.left + r.width / 2, r.top); });
    const hide = () => { tooltip().hidden = true; };
    node.addEventListener("pointerleave", hide);
    node.addEventListener("blur", hide);
  });
}

function rankedBars(rows, { total, icons, action }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return `<ol class="bars">${rows.map((r) => {
    const pct = total ? ((r.count / total) * 100).toFixed(1) : "0";
    return `<li><button type="button" class="bar-row" data-${action}="${esc(r.key)}"
        data-tip="<b>${esc(esc(r.label))}</b><br>${r.count.toLocaleString()} 件（${pct}%）">
      ${symbolHtml(r.cls, icons)}<span class="bar-label">${esc(r.label)}</span>
      <span class="bar-track"><span class="bar" style="width:${(r.count / max) * 100}%"></span></span>
      <span class="bar-value">${r.count.toLocaleString()}</span></button></li>`;
  }).join("")}</ol>`;
}

function monthColumns(months) {
  const max = Math.max(1, ...months.map((m) => m.count));
  const peak = months.reduce((a, b) => (b.count > a.count ? b : a), months[0]);
  return `<div class="cols" role="img" aria-label="観測月ごとの件数">${months.map((m) => `
      <div class="col" tabindex="0" data-tip="<b>${m.month}月</b><br>${m.count.toLocaleString()} 件">
        <span class="col-value">${m === peak && m.count ? m.count.toLocaleString() : ""}</span>
        <span class="col-bar" style="height:${(m.count / max) * 100}%"></span>
        <span class="col-label">${m.month}</span>
      </div>`).join("")}</div><div class="cols-unit">月</div>`;
}

const table = { sort: { key: "observed_on", dir: -1 }, query: "" };
const TABLE_COLS = [
  { key: "photo", label: "", sortable: false },
  { key: "common_name", label: "和名" },
  { key: "scientific_name", label: "学名" },
  { key: "class", label: "綱" },
  { key: "family", label: "科" },
  { key: "observed_on", label: "観測日" },
  { key: "link", label: "", sortable: false },
];
const sortValue = (p, key) => (key === "class" ? p.class_common ?? p.class_scientific : key === "family" ? p.family_common ?? p.family_scientific : p[key]) ?? "";

function renderTable(pane, visible) {
  const q = table.query.trim().toLowerCase();
  const rows = visible
    .filter(({ properties: p }) => !q || [p.common_name, p.scientific_name, p.family_common, p.class_common, p.user_login]
      .some((v) => (v ?? "").toLowerCase().includes(q)))
    .sort((a, b) => table.sort.dir * String(sortValue(a.properties, table.sort.key)).localeCompare(String(sortValue(b.properties, table.sort.key)), "ja"));
  const head = TABLE_COLS.map((c) => {
    if (c.sortable === false) return `<th class="c-${c.key}"><span class="sr">${c.key === "photo" ? "写真" : "リンク"}</span></th>`;
    const on = table.sort.key === c.key;
    const aria = on ? (table.sort.dir > 0 ? "ascending" : "descending") : "none";
    return `<th aria-sort="${aria}"><button type="button" data-sort="${c.key}">${c.label}<span class="arrow" aria-hidden="true">${on ? (table.sort.dir > 0 ? "▲" : "▼") : ""}</span></button></th>`;
  }).join("");
  const body = rows.slice(0, TABLE_LIMIT).map(({ properties: p }) => `<tr>
      <td class="c-photo">${p.photo_url ? `<button type="button" class="zoom" data-zoom-obs="${esc(p.obs_id)}" aria-label="${esc(p.common_name || p.scientific_name || "")}の写真を拡大"><img src="${esc(thumbUrl(p.photo_url))}" alt="" loading="lazy"></button>` : ""}</td>
      <td>${esc(p.common_name ?? "")}</td><td class="sci">${esc(p.scientific_name ?? "")}</td>
      <td>${esc(p.class_common ?? p.class_scientific ?? UNCLASSIFIED)}</td><td>${esc(p.family_common ?? p.family_scientific ?? "")}</td>
      <td class="num">${esc(p.observed_on ?? "")}</td>
      <td class="c-link">${p.observation_url ? `<a href="${esc(p.observation_url)}" target="_blank" rel="noopener">iNaturalist</a>` : ""}</td></tr>`).join("");
  const note = rows.length > TABLE_LIMIT ? `先頭の ${TABLE_LIMIT} 件を表示しています。全 ${rows.length.toLocaleString()} 件は CSV で保存できます。` : "";
  pane.querySelector(".table-count").textContent = `${rows.length.toLocaleString()} 件`;
  pane.querySelector(".table-wrap").innerHTML = rows.length
    ? `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${note ? `<p class="more">${note}</p>` : ""}`
    : `<p class="empty">条件に合う記録はありません。検索語を変えるか、絞り込みを解除してください。</p>`;
  pane.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    const key = b.dataset.sort;
    table.sort = { key, dir: table.sort.key === key ? -table.sort.dir : key === "observed_on" ? -1 : 1 };
    renderTable(pane, visible);
  }));
  pane._rows = rows;
}

/**
 * グラフ/表ダイアログの中身。
 * actions: { onPickClass(classKey), onToggleSpecies(sci) }
 */
export function renderCharts(dialogEl, visible, icons, actions) {
  const s = summaryStats(visible);
  const classes = countByClass(visible).map((r) => ({ ...r, cls: r.key }));
  const species = speciesList(visible, "").slice(0, TOP_SPECIES)
    .map((r) => ({ key: r.scientific_name, label: r.common_name || r.scientific_name, count: r.count, cls: r.class_scientific }));
  const overview = dialogEl.querySelector('[data-pane="overview"]');
  overview.innerHTML = visible.length ? `
    <div class="kpis">
      <div class="kpi"><span class="num">${s.observations.toLocaleString()}</span><span class="label">観測</span></div>
      <div class="kpi"><span class="num">${s.species.toLocaleString()}</span><span class="label">種</span></div>
      <div class="kpi"><span class="num">${s.observers.toLocaleString()}</span><span class="label">観測者</span></div>
    </div>
    <div class="chart-grid">
      <section class="chart-card wide">
        <h2>季節ごとの観測数</h2>
        <p class="hint">観測月で集計（年はまとめています）</p>
        ${monthColumns(countByMonth(visible))}
      </section>
      <section class="chart-card">
        <h2>分類（綱）ごとの観測数</h2>
        <p class="hint">行をクリックすると、その綱で絞り込みます</p>
        ${rankedBars(classes, { total: s.observations, icons, action: "class" })}
      </section>
      <section class="chart-card">
        <h2>よく記録されている種</h2>
        <p class="hint">上位 ${TOP_SPECIES} 種。行をクリックすると地図でその種を選択します</p>
        ${rankedBars(species, { total: s.observations, icons, action: "species" })}
      </section>
    </div>` : `<p class="empty">表示中の記録がありません。絞り込みを解除すると集計が表示されます。</p>`;
  overview.querySelectorAll("[data-class]").forEach((b) => b.addEventListener("click", () => actions.onPickClass(b.dataset.class)));
  overview.querySelectorAll("[data-species]").forEach((b) => b.addEventListener("click", () => actions.onToggleSpecies(b.dataset.species)));
  bindTips(overview);

  const pane = dialogEl.querySelector('[data-pane="table"]');
  if (!pane.querySelector(".table-tools")) {
    pane.innerHTML = `
      <div class="table-tools">
        <input type="search" class="search" placeholder="和名・学名・科・観測者で検索" aria-label="表を検索">
        <span class="table-count"></span>
        <button type="button" class="btn-csv">CSV で保存</button>
      </div>
      <div class="table-wrap"></div>`;
    pane.querySelector("input").addEventListener("input", (e) => { table.query = e.target.value; renderTable(pane, pane._visible); });
    pane.querySelector(".btn-csv").addEventListener("click", () => {
      const blob = new Blob([toCsv(pane._rows ?? [])], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `rakuno-ikimono-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }
  pane._visible = visible;
  renderTable(pane, visible);
}

export function setupChartsDialog(dialogEl, openBtn, onOpen) {
  openBtn.addEventListener("click", () => { dialogEl.showModal(); onOpen(); });
  dialogEl.querySelector(".close").addEventListener("click", () => dialogEl.close());
  dialogEl.addEventListener("click", (e) => { if (e.target === dialogEl) dialogEl.close(); });
  dialogEl.addEventListener("close", () => { if (tip.el) tip.el.hidden = true; });
  dialogEl.querySelectorAll("[role=tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      dialogEl.querySelectorAll("[role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      dialogEl.querySelectorAll(".tab-pane").forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
    });
  });
}
