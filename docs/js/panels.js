// グラフ・表のダイアログと、写真の拡大表示
import { speciesList, countByKind, countByMonth, summaryStats, toCsv, thumbUrl, largeUrl, popupModel, UNCLASSIFIED } from "./model.js";
import { kindOf, gradeLabel } from "./kinds.js";
import { gradeMark } from "./map.js";
import { esc } from "./sidebar.js";

const TOP_SPECIES = 10;

/** 一覧やグラフの行頭に付ける、なかまの色の丸 */
function kindDot(key) {
  return `<span class="sym" aria-hidden="true"><span class="dot" style="background:${kindOf(key).color}"></span></span>`;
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
      <span class="gchip ${m.grade.research ? "r" : "n"}">${gradeMark(m.grade.research, m.grade.label)}${esc(m.grade.label)}</span>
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

function rankedBars(rows, { total, action }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return `<ol class="bars">${rows.map((r) => {
    const pct = total ? ((r.count / total) * 100).toFixed(1) : "0";
    return `<li><button type="button" class="bar-row" data-${action}="${esc(r.key)}"
        data-tip="<b>${esc(esc(r.label))}</b><br>${r.count.toLocaleString()} 件（${pct}%）">
      ${kindDot(r.kind)}<span class="bar-label">${esc(r.label)}</span>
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
  { key: "quality_grade", label: "確かさ" },
  { key: "link", label: "", sortable: false },
];
const sortValue = (p, key) => (key === "class" ? p.class_common ?? p.class_scientific
  : key === "family" ? p.family_common ?? p.family_scientific
    : key === "quality_grade" ? gradeLabel(p.quality_grade) : p[key]) ?? "";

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
  const body = rows.map(({ properties: p }) => `<tr>
      <td class="c-photo">${p.photo_url ? `<button type="button" class="zoom" data-zoom-obs="${esc(p.obs_id)}" aria-label="${esc(p.common_name || p.scientific_name || "")}の写真を拡大"><img src="${esc(thumbUrl(p.photo_url))}" alt="" loading="lazy"></button>` : ""}</td>
      <td>${esc(p.common_name ?? "")}</td><td class="sci">${esc(p.scientific_name ?? "")}</td>
      <td>${esc(p.class_common ?? p.class_scientific ?? UNCLASSIFIED)}</td><td>${esc(p.family_common ?? p.family_scientific ?? "")}</td>
      <td class="num">${esc(p.observed_on ?? "")}</td>
      <td class="c-grade">${gradeMark(p.quality_grade === "research", gradeLabel(p.quality_grade))}${esc(gradeLabel(p.quality_grade))}</td>
      <td class="c-link">${p.observation_url ? `<a href="${esc(p.observation_url)}" target="_blank" rel="noopener">iNaturalist</a>` : ""}</td></tr>`).join("");
  pane.querySelector(".table-count").textContent = `${rows.length.toLocaleString()} 件`;
  pane.querySelector(".table-wrap").innerHTML = rows.length
    ? `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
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
export function renderCharts(dialogEl, visible, actions) {
  const s = summaryStats(visible);
  const kinds = countByKind(visible).map((r) => ({ ...r, kind: r.key }));
  const species = speciesList(visible, "").slice(0, TOP_SPECIES)
    .map((r) => ({ key: r.scientific_name, label: r.common_name || r.scientific_name, count: r.count, kind: r.kind }));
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
        <h2>なかまごとの観測数</h2>
        <p class="hint">行を押すと、そのなかまだけを表示します</p>
        ${rankedBars(kinds, { total: s.observations, action: "class" })}
      </section>
      <section class="chart-card">
        <h2>よく記録されている種</h2>
        <p class="hint">上位 ${TOP_SPECIES} 種。行を押すと、その種を選びます</p>
        ${rankedBars(species, { total: s.observations, action: "species" })}
      </section>
    </div>` : `<p class="empty">表示中の記録がありません。絞り込みを解除すると集計が表示されます。</p>`;
  overview.querySelectorAll("[data-class]").forEach((b) => b.addEventListener("click", () => actions.onPickClass(b.dataset.class)));
  overview.querySelectorAll("[data-species]").forEach((b) => b.addEventListener("click", () => actions.onToggleSpecies(b.dataset.species)));
  bindTips(overview);

  const pane = dialogEl.querySelector('[data-pane="table"]');
  if (!pane.querySelector(".table-tools")) {
    pane.innerHTML = `
      <div class="table-tools">
        <label class="search"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          <input type="search" placeholder="和名・学名・科・観測者で検索" aria-label="表を検索"></label>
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
