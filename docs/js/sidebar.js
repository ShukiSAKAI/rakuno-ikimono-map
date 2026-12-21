// サイドバー（スマホでは下からのシート）: 名前でさがす・選んでいる条件・しぼりこむ・分類の一覧
import {
  facetCounts, suggest, toggleIn, normalizeName, applyFilters, taxonList, childLevel, BROWSE_LEVELS, LEVEL_NAME, UNCLASSIFIED, EMPTY_FILTERS,
} from "./model.js";
import { KINDS, GRADES, kindOf, gradeLabel } from "./kinds.js";

const LEVEL_LABEL = { kind: "なかま", species: "種", genus: "属", family: "科", order: "目" };
const FILTER_OF = { kind: "class", species: "species", genus: "genus", family: "family", order: "order" };

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** なかまの丸い印（色の丸に白いアイコン） */
export function kindBadge(key, { size } = {}) {
  const k = kindOf(key);
  const style = `--c:${k.color}${size ? `;--s:${size}px` : ""}`;
  return `<span class="badge" style="${style}" aria-hidden="true">${k.icon ? `<img src="icons/${k.icon}.png" alt="">` : ""}</span>`;
}

function formatUpdated(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" });
}

/** 検索語に当たる部分に印を付ける（ひらがな・カタカナの違いは無視して探す） */
function highlight(text, query) {
  const t = String(text ?? "");
  const q = query.trim();
  const i = normalizeName(t).indexOf(normalizeName(q));
  if (!q || i < 0) return esc(t);
  return `${esc(t.slice(0, i))}<mark>${esc(t.slice(i, i + q.length))}</mark>${esc(t.slice(i + q.length))}`;
}

/**
 * el: サイドバーの要素
 * deps: {
 *   features, index（searchIndex の結果）, years（すべての年度）, meta,
 *   onChange(filters, { fit }), inView(features) → そのうち地図に映っているもの（「地図に映っている分類」用）, onAbout()
 * }
 * 返り値: { render(state), refreshInView(), isOpen() }。state: { filters, visible, base }
 */
export function createSidebar(el, deps) {
  // level: 分類の一覧で並べている段、path: たどってきた分類 [{ level, key, name }]
  const ui = { tab: "find", scope: "all", open: false, query: "", hl: -1, level: "order", path: [] };
  let state = null;
  const nameOf = new Map(deps.index.map((e) => [`${e.level}|${e.key}`, e.jp || e.sci || e.key]));

  el.innerHTML = `
    <button type="button" class="handle" data-sheet aria-expanded="false" aria-label="ひらく"></button>
    <div class="sb-top">
      <div class="brand"><img class="logo" src="logo.svg" alt=""><h1>酪農学園大学<br>生き物探しマップ</h1></div>
      <div class="count" aria-live="polite"><span class="num" data-count></span><small>件の記録</small></div>
      <div class="finder">
        <label class="search">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          <input id="q" type="search" autocomplete="off" enterkeyhint="search" placeholder="名前でさがす（種・属・科・目）"
            aria-label="名前でさがす" role="combobox" aria-controls="sugg" aria-expanded="false" aria-autocomplete="list">
        </label>
        <div id="sugg" class="sugg" role="listbox" aria-label="候補" hidden></div>
      </div>
      <div class="active" data-tags aria-label="選んでいる条件"></div>
    </div>
    <div class="tabs" role="group" aria-label="表示する内容">
      <button type="button" data-tab="find" aria-pressed="true">しぼりこむ</button>
      <button type="button" data-tab="list" aria-pressed="false">分類の一覧</button>
    </div>
    <div class="pane" data-pane></div>`;

  const $ = (sel) => el.querySelector(sel);
  const input = $("#q");
  const sugg = $("#sugg");

  // ---- 名前でさがす ----
  function showSugg() {
    const q = ui.query;
    ui.hl = -1;
    if (!q.trim()) { showStarters(); return; }
    const groups = suggest(deps.index, q);
    sugg.innerHTML = groups.length
      ? groups.map(([lv, list]) => `<h3>${LEVEL_LABEL[lv]}</h3>${list.map((e) => `
          <button type="button" role="option" id="sg-${lv}-${esc(e.key).replace(/\W/g, "_")}" data-pick="${lv}|${esc(e.key)}">
            ${kindBadge(e.kind, { size: 24 })}
            <span class="nm">${highlight(e.jp || e.sci, q)}${e.jp && e.sci ? `<span class="sci">${highlight(e.sci, q)}</span>` : ""}</span>
            <span class="c num">${e.count.toLocaleString()}件</span></button>`).join("")}`).join("")
      : `<div class="none">「${esc(q)}」に当たる名前はありません。ひらがな・カタカナ・学名のどれでもさがせます。</div>`;
    sugg.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  /** 何も打っていないときの候補: なかま・記録の多い目と、分類の一覧へのボタン（名前を知らなくても選べるように） */
  function showStarters() {
    const orders = deps.index.filter((e) => e.level === "order").sort((a, b) => b.count - a.count).slice(0, 6);
    sugg.innerHTML = `<h3>なかまから選ぶ</h3>
      <div class="sugg-kinds">${KINDS.map((k) => `<button type="button" role="option" id="sg-kind-${k.key}" data-pick="kind|${k.key}">
        ${kindBadge(k.key, { size: 22 })}<span class="nm">${esc(k.label)}</span></button>`).join("")}</div>
      <h3>目から選ぶ（記録の多い順）</h3>${orders.map((e) => `
        <button type="button" role="option" id="sg-order-${esc(e.key).replace(/\W/g, "_")}" data-pick="order|${esc(e.key)}">
          ${kindBadge(e.kind, { size: 24 })}<span class="nm">${esc(e.jp || e.sci)}<span class="sci">${esc(e.sci)}</span></span>
          <span class="c num">${e.count.toLocaleString()}件</span></button>`).join("")}
      <button type="button" class="sugg-browse" data-browse>目・科・属を一覧から順にたどる<span aria-hidden="true">›</span></button>`;
    ui.hl = -1;
    sugg.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  function closeSugg() {
    sugg.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  input.addEventListener("input", () => { ui.query = input.value; showSugg(); });
  input.addEventListener("focus", () => showSugg());
  input.addEventListener("click", () => { if (sugg.hidden) showSugg(); });
  input.addEventListener("keydown", (e) => {
    const opts = [...sugg.querySelectorAll("[data-pick]")];
    if (e.key === "Escape") { closeSugg(); return; }
    if (!opts.length || sugg.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      opts[ui.hl]?.classList.remove("hl");
      ui.hl = (ui.hl + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
      opts[ui.hl].classList.add("hl");
      opts[ui.hl].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", opts[ui.hl].id);
    } else if (e.key === "Enter") {
      e.preventDefault();
      (opts[ui.hl] ?? opts[0]).click();
    }
  });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".finder")) closeSugg(); });

  function pick(level, key) {
    const f = state.filters;
    const field = FILTER_OF[level];
    const cur = f[field] ?? [];
    ui.query = "";
    input.value = "";
    closeSugg();
    deps.onChange({ ...f, [field]: cur.includes(key) ? cur : [...cur, key] });
  }

  // ---- 選んでいる条件 ----
  function tagsHtml(f) {
    const tags = [
      ...(f.class ?? []).map((k) => ["class", k, kindOf(k).label, "なかま"]),
      ...["order", "family", "genus"].flatMap((lv) => (f[lv] ?? []).map((v) => [lv, v, nameOf.get(`${lv}|${v}`) ?? v, LEVEL_LABEL[lv]])),
      ...(f.species ?? []).map((v) => ["species", v, nameOf.get(`species|${v}`) ?? v, "種"]),
      ...(f.year != null ? [["year", "", `${f.year}年度`, ""]] : []),
      ...(f.grade ? [["grade", "", gradeLabel(f.grade), "確かさ"]] : []),
      ...(f.dateFrom || f.dateTo ? [["date", "", `${f.dateFrom ?? "…"} 〜 ${f.dateTo ?? "…"}`, "期間"]] : []),
    ];
    if (!tags.length) return "";
    return tags.map(([lv, v, name, label]) => `<span class="tag">${label ? `<em>${label}</em>` : ""}${esc(name)}<button type="button"
        data-untag="${lv}|${esc(v)}" aria-label="${esc(name)}を外す"><svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></span>`).join("")
      + `<button type="button" class="link" data-clear>すべて外す</button>`;
  }
  function untag(lv, v) {
    const f = { ...state.filters };
    if (lv === "year" || lv === "grade") f[lv] = null;
    else if (lv === "date") { f.dateFrom = null; f.dateTo = null; }
    else f[lv] = toggleIn(f[lv], v);
    deps.onChange(f);
  }

  // ---- しぼりこむ ----
  function findHtml() {
    const f = state.filters;
    const c = facetCounts(deps.features, f);
    const sel = new Set(f.class ?? []);
    const kinds = `<div class="kinds ${sel.size ? "some" : ""}" role="group" aria-label="なかまで絞り込む">${KINDS.map((k) => `
      <button type="button" class="kind" data-kind="${k.key}" aria-pressed="${sel.has(k.key)}" style="--c:${k.color}">
        ${kindBadge(k.key)}<span class="kn">${esc(k.label)}</span><span class="n num">${(c.kinds.get(k.key) ?? 0).toLocaleString()}</span></button>`).join("")}</div>`;
    const years = `<div class="pills" role="group" aria-label="年度">
      <button type="button" class="pill" data-year="" aria-pressed="${f.year == null}">すべて</button>${deps.years.map((y) => `
      <button type="button" class="pill" data-year="${y}" aria-pressed="${f.year === y}">${y}年度<small class="num">${(c.years.get(y) ?? 0).toLocaleString()}件</small></button>`).join("")}</div>`;
    const grades = `<div class="pills" role="group" aria-label="確かさ">
      <button type="button" class="pill" data-grade="" aria-pressed="${!f.grade}">すべて</button>${GRADES.map((g) => `
      <button type="button" class="pill" data-grade="${g.key}" aria-pressed="${f.grade === g.key}"><span class="mk ${g.key === "research" ? "" : "o"}" aria-hidden="true"></span>${g.label}<small class="num">${(c.grades.get(g.key) ?? 0).toLocaleString()}件</small></button>`).join("")}</div>
      <p class="note">研究用：iNaturalist で複数の人が名前に同意した記録。要同定：名前の確認を待っている記録。地図では研究用を濃い色、それ以外を淡い色で描いています。</p>`;
    const dateOpen = Boolean(f.dateFrom || f.dateTo) || el.querySelector("details.more")?.open;
    return `<div class="h">なかま<span>押すと絞り込み・点の色の見本</span></div>${kinds}
      <div class="h">年度</div>${years}
      <div class="h">確かさ（品質グレード）</div>${grades}
      <details class="more" ${dateOpen ? "open" : ""}><summary>期間を指定する</summary>
        <div class="fields">
          <label>この日から<input type="date" data-date="dateFrom" value="${esc(f.dateFrom ?? "")}"></label>
          <label>この日まで<input type="date" data-date="dateTo" value="${esc(f.dateTo ?? "")}"></label>
        </div></details>
      <div class="foot">データ：iNaturalist${deps.meta?.updated_at ? `　更新 ${esc(formatUpdated(deps.meta.updated_at))}` : ""}<br>
        <button type="button" class="link" data-about>このページについて</button></div>`;
  }

  // ---- 分類の一覧（目 → 科 → 属 → 種 とたどれる） ----
  const taxonName = (e) => (e.key === UNCLASSIFIED ? `${LEVEL_NAME[e.level]}が不明` : e.jp || e.sci || e.key);
  function listHtml() {
    const f = state.filters;
    const parent = ui.path.at(-1) ?? null;
    const levels = parent ? BROWSE_LEVELS.slice(BROWSE_LEVELS.indexOf(parent.level) + 1) : BROWSE_LEVELS;
    if (!levels.includes(ui.level)) ui.level = levels[0];
    const lv = ui.level;
    const next = childLevel(lv);
    // 同じ段はいくつも選べるよう、その段の選択以外の条件で候補を出す
    const base = applyFilters(deps.features, { ...f, [lv]: null });
    const rows = taxonList(ui.scope === "view" ? deps.inView(base) : base, lv, parent);
    const sel = new Set(f[lv] ?? []);
    const ordered = [...rows.filter((r) => sel.has(r.key)), ...rows.filter((r) => !sel.has(r.key))];
    const crumbs = parent ? `<nav class="crumbs" aria-label="たどった分類">
        <button type="button" class="link" data-crumb="-1">すべての${LEVEL_NAME[ui.path[0].level]}</button>${ui.path.map((c, i) => `<span aria-hidden="true">›</span>${
          i < ui.path.length - 1 ? `<button type="button" class="link" data-crumb="${i}">${esc(c.name)}</button>` : `<b>${esc(c.name)}</b>`}`).join("")}
      </nav>
      <button type="button" class="pill whole" data-tx="${parent.level}|${esc(parent.key)}" aria-pressed="${(f[parent.level] ?? []).includes(parent.key)}">${esc(parent.name)}全体でしぼりこむ</button>` : "";
    const empty = !rows.length ? `<p class="list-empty">${ui.scope === "view" ? "地図の範囲に記録がありません。地図を動かすか、縮小してください。" : "条件に合う記録がありません。"}</p>` : "";
    return `<div class="seg" role="group" aria-label="一覧の範囲">
        <button type="button" data-scope="all" aria-pressed="${ui.scope === "all"}">条件に合う分類</button>
        <button type="button" data-scope="view" aria-pressed="${ui.scope === "view"}">地図に映っている分類</button></div>
      <div class="levels" role="group" aria-label="並べる段">${levels.map((l) => `<button type="button" data-level="${l}" aria-pressed="${l === lv}">${LEVEL_NAME[l]}</button>`).join("")}</div>
      ${crumbs}
      <div class="list-meta"><span>${rows.length.toLocaleString()}${LEVEL_NAME[lv]}　押すとしぼりこみ（複数選べます）${next ? `。右の「${LEVEL_NAME[next]} ›」で中へ` : ""}</span>
        ${sel.size ? `<button type="button" class="link" data-clear-level>選択を外す</button>` : ""}</div>
      <ul class="list" aria-label="${LEVEL_NAME[lv]}の一覧">${ordered.map((r) => {
        const name = taxonName(r);
        return `<li style="--c:${kindOf(r.kind).color}">
          <button type="button" class="tx" data-tx="${lv}|${esc(r.key)}" aria-pressed="${sel.has(r.key)}">
            <span class="dot" aria-hidden="true"></span>
            <span class="nm"><span class="jp">${esc(name)}</span>${r.sci && r.jp ? `<span class="sci">${esc(r.sci)}</span>` : ""}</span>
            <span class="c"><span class="num">${r.count.toLocaleString()}</span>件</span></button>
          ${next && r.children ? `<button type="button" class="drill" data-drill="${lv}|${esc(r.key)}" aria-label="${esc(name)}の中の${LEVEL_NAME[next]}を見る（${r.children}${LEVEL_NAME[next]}）"><span class="num">${r.children}</span>${LEVEL_NAME[next]}<span aria-hidden="true">›</span></button>` : ""}
        </li>`;
      }).join("")}</ul>${empty}`;
  }
  function drill(level, key) {
    const e = taxonList(deps.features, level).find((r) => r.key === key);
    ui.path.push({ level, key, name: e ? taxonName(e) : key });
    ui.level = childLevel(level);
    drawPane();
    $("[data-pane]").scrollTop = 0;
  }

  function drawPane() {
    const pane = $("[data-pane]");
    const keep = pane.scrollTop;
    // 描き直しても、キーボードで選んでいたボタンにフォーカスを戻す
    const a = document.activeElement;
    const key = a && pane.contains(a) ? ["kind", "year", "grade", "tx", "scope", "level"].find((k) => a.dataset[k] !== undefined) : null;
    const refocus = key ? `[data-${key}="${CSS.escape(a.dataset[key])}"]` : null;
    pane.innerHTML = ui.tab === "find" ? findHtml() : listHtml();
    pane.scrollTop = keep;
    if (refocus) pane.querySelector(refocus)?.focus({ preventScroll: true });
  }

  function render(next) {
    state = next;
    el.classList.toggle("open", ui.open);
    const handle = $("[data-sheet]");
    handle.setAttribute("aria-expanded", String(ui.open));
    handle.setAttribute("aria-label", ui.open ? "たたむ" : "ひらく");
    $("[data-count]").textContent = state.visible.length.toLocaleString();
    const tags = tagsHtml(state.filters);
    $("[data-tags]").innerHTML = tags;
    $("[data-tags]").hidden = !tags;
    el.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === ui.tab)));
    drawPane();
  }

  el.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t || !el.contains(t)) return;
    const d = t.dataset;
    const f = state.filters;
    if (d.pick) { const [lv, key] = d.pick.split("|"); pick(lv, key); }
    else if (d.kind) deps.onChange({ ...f, class: toggleIn(f.class, d.kind) });
    else if (d.year !== undefined) deps.onChange({ ...f, year: d.year === "" ? null : Number(d.year) });
    else if (d.grade !== undefined) deps.onChange({ ...f, grade: d.grade || null });
    else if (d.tx) { const [lv, key] = d.tx.split("|"); deps.onChange({ ...f, [lv]: toggleIn(f[lv], key) }, { fit: ui.scope !== "view" }); }
    else if (d.drill) { const [lv, key] = d.drill.split("|"); drill(lv, key); }
    else if (d.crumb !== undefined) {
      const i = Number(d.crumb);
      ui.level = i < 0 ? ui.path[0].level : childLevel(ui.path[i].level);
      ui.path = i < 0 ? [] : ui.path.slice(0, i + 1);
      drawPane();
    }
    else if (d.level) { ui.level = d.level; drawPane(); }
    else if (d.clearLevel !== undefined) deps.onChange({ ...f, [ui.level]: null }, { fit: ui.scope !== "view" });
    else if (d.browse !== undefined) { closeSugg(); input.blur(); ui.tab = "list"; ui.level = "order"; ui.path = []; ui.open = true; render(state); }
    else if (d.untag) { const [lv, v] = d.untag.split("|"); untag(lv, v); }
    else if (d.clear !== undefined) deps.onChange({ ...EMPTY_FILTERS });
    else if (d.tab) { ui.tab = d.tab; ui.open = true; render(state); }
    else if (d.scope) { ui.scope = d.scope; drawPane(); }
    else if (d.sheet !== undefined) { ui.open = !ui.open; render(state); }
    else if (d.about !== undefined) deps.onAbout();
  });
  el.addEventListener("change", (e) => {
    const inp = e.target.closest("input[data-date]");
    if (inp) deps.onChange({ ...state.filters, [inp.dataset.date]: inp.value || null });
  });

  return {
    render,
    /** 地図を動かしたとき、「地図に映っている分類」を開いていれば描き直す */
    refreshInView() { if (state && ui.tab === "list" && ui.scope === "view") drawPane(); },
    isOpen: () => ui.open,
  };
}
