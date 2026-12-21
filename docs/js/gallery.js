// 写真（月ごとのタイル）と図鑑（種ごとのカード）。右端の独自スクロールバーで月やまとまりごとに移動できる
import { galleryItems, groupByMonth, speciesCards, groupCards, LEVEL_NAME, UNCLASSIFIED } from "./model.js";
import { kindKey, kindOf, gradeLabel } from "./kinds.js";
import { gradeMark } from "./map.js";
import { esc, kindBadge } from "./sidebar.js";
import { createScrubber } from "./scrubber.js";

const nameOf = (p) => p.common_name || p.scientific_name || UNCLASSIFIED;
const slashDate = (d) => (d ? d.replaceAll("-", "/") : "不明");

// ---- 写真 -----------------------------------------------------------------

function photoTile(p, i) {
  const k = kindKey(p);
  const research = p.quality_grade === "research";
  const grade = gradeLabel(p.quality_grade);
  return `<button type="button" class="ph" data-i="${i}" style="--c:${kindOf(k).color}"
      aria-label="${esc(nameOf(p))}（${esc(grade)}、${esc(p.observed_on ?? "日付不明")}）の写真を拡大">
    <img src="${esc(p.photo_url)}" alt="" loading="lazy" decoding="async">
    ${kindBadge(k, { size: 24 }).replace('class="badge"', 'class="badge k"')}${gradeMark(research, grade)}
    <span class="cap">${esc(nameOf(p))}（${esc(grade)}）</span>
  </button>`;
}

/** 年月ごと（新しい順・古い順）または月ごと（季節）に分ける */
function sectionsFor(items, sort) {
  if (sort === "month") {
    return groupByMonth(items).map((g) => ({ month: g.month, year: null, items: g.items }));
  }
  const out = [];
  for (const p of items) {
    const key = p.observed_on ? p.observed_on.slice(0, 7) : "";
    if (out.at(-1)?.key !== key) out.push({ key, month: key ? Number(key.slice(5)) : null, year: key ? Number(key.slice(0, 4)) : null, items: [] });
    out.at(-1).items.push(p);
  }
  return out;
}

function monthHead(s) {
  const n = `${s.items.length.toLocaleString()}枚`;
  return s.month
    ? `<h2 class="month"><b class="num">${s.month}</b><span>月</span><small>${s.year ? `${s.year}年　` : ""}${n}</small></h2>`
    : `<h2 class="month"><span>日付不明</span><small>${n}</small></h2>`;
}

/** すべての写真を描く（画像は見える近くに来てから読み込む）。返り値はスクロールバーの目印 */
function renderPhotos(content, items, { sort, onOpen }) {
  const sections = sectionsFor(items, sort);
  const flat = sections.flatMap((s) => s.items); // 拡大表示で前後に送る順番
  let i = 0;
  content.innerHTML = sections.map((s) => `<section class="g-section">${monthHead(s)}
      <div class="photos">${s.items.map((p) => photoTile(p, i++)).join("")}</div></section>`).join("");
  content.onclick = (e) => {
    const t = e.target.closest(".ph");
    if (t) onOpen(flat, Number(t.dataset.i), "写真");
  };
  content.onpointerover = content.onpointerout = null;
  const els = content.querySelectorAll(".g-section");
  return sections.map((s, k) => {
    const label = !s.month ? "日付不明" : s.year ? `${s.year}年${s.month}月` : `${s.month}月`;
    // 目盛りの文字: 年月の並びでは年が変わるところに年、季節の並びでは月
    const tick = !s.month ? "?" : s.year ? (sections[k - 1]?.year !== s.year ? String(s.year) : null) : `${s.month}月`;
    return { el: els[k], label, tick };
  });
}

// ---- 図鑑 -----------------------------------------------------------------

function monthBars(months) {
  const max = Math.max(1, ...months);
  const label = months.map((n, i) => (n ? `${i + 1}月 ${n}件` : "")).filter(Boolean).join("、") || "記録の月が不明";
  return `<div class="months" role="img" aria-label="見られた月: ${label}">${months.map((n, i) => `<i class="${n ? "" : "z"}" style="--h:${n ? 0.25 + 0.75 * (n / max) : 0.1}" title="${i + 1}月 ${n}件"></i>`).join("")}</div>
    <div class="axis" aria-hidden="true"><span>1月</span><span>6月</span><span>12月</span></div>`;
}

function card(c, i) {
  const k = kindOf(c.kind);
  const cover = c.photos[0];
  const other = c.count - c.research;
  const photo = cover
    ? `<img class="c-img a" src="${esc(cover.photo_url)}" alt="" loading="lazy" decoding="async"><img class="c-img b" alt="" aria-hidden="true">`
    : `<span class="c-noimg">写真なし</span>`;
  const dots = c.photos.length > 1
    ? `<span class="c-dots" aria-hidden="true">${c.photos.slice(0, 8).map((_, j) => `<i class="${j === 0 ? "on" : ""}"></i>`).join("")}</span>` : "";
  const name = c.common_name || c.scientific_name;
  return `<article class="zc" data-i="${i}" style="--c:${k.color}">
    <button type="button" class="pic" ${cover ? "" : "disabled"} aria-label="${esc(name)}の写真を見る（${c.photos.length}枚）">
      ${photo}${dots}${kindBadge(c.kind)}${c.photos.length ? `<span class="c-num">${c.photos.length}枚</span>` : ""}
    </button>
    <div class="body">
      <h3>${esc(name)}</h3>
      <span class="sci">${esc(c.scientific_name)}</span>
      <div class="gbar" role="img" aria-label="研究用 ${c.research}件、要同定ほか ${other}件"><i style="flex:${c.research}"></i><b style="flex:${other}"></b></div>
      <div class="gtxt">${gradeMark(true, "研究用")}研究用 <span class="num">${c.research}</span>　${gradeMark(false, "要同定ほか")}要同定ほか <span class="num">${other}</span></div>
      <dl><dt>記録</dt><dd><span class="num">${c.count.toLocaleString()}</span>件</dd><dt>はじめて</dt><dd>${slashDate(c.first)}</dd><dt>さいきん</dt><dd>${slashDate(c.last)}</dd></dl>
      ${monthBars(c.months)}
      <button type="button" class="link go">地図で見る</button>
    </div>
  </article>`;
}

function groupHead(g, level) {
  if (level === "kind") return `<h2 class="zh" style="--c:${kindOf(g.key).color}">${kindBadge(g.key)}${esc(g.jp)}<small>${g.cards.length}種</small></h2>`;
  if (level === "kana") return `<h2 class="zh kana"><span class="kana-mark">${esc(g.jp)}</span><small>${g.cards.length}種</small></h2>`;
  const name = g.key === UNCLASSIFIED ? `${LEVEL_NAME[level]}が不明` : g.jp || g.sci;
  return `<h2 class="zh" style="--c:${kindOf(g.kind).color}"><span class="zh-dot" aria-hidden="true"></span>${esc(name)}${g.jp && g.sci ? `<i class="sci">${esc(g.sci)}</i>` : ""}<small>${g.cards.length}種</small></h2>`;
}

/** すべてのカードを描く。level があれば見出しでまとめる。返り値はスクロールバーの目印 */
function renderZukan(content, cards, { level, onOpen, onShowOnMap }) {
  const groups = level ? groupCards(cards, level) : [{ key: "all", cards }];
  const flat = groups.flatMap((g) => g.cards);
  let n = 0;
  content.innerHTML = groups.map((g) => `<section class="g-section">${level ? groupHead(g, level) : ""}
      <div class="zk">${g.cards.map((c) => card(c, n++)).join("")}</div></section>`).join("");
  content.onclick = (e) => {
    const el = e.target.closest(".zc");
    if (!el) return;
    const c = flat[Number(el.dataset.i)];
    if (e.target.closest(".go")) onShowOnMap(c.scientific_name);
    else if (e.target.closest(".pic") && c.photos.length) onOpen(c.photos, 0, "同じ種の写真");
  };
  setupCycling(content, flat);
  if (!level) return [];
  const els = content.querySelectorAll(".g-section");
  return groups.map((g, k) => {
    const name = g.key === UNCLASSIFIED ? `${LEVEL_NAME[level]}が不明` : g.jp || g.sci;
    return { el: els[k], label: name, tick: level === "kana" ? name : name.length > 5 ? `${name.slice(0, 5)}…` : name };
  });
}

/**
 * カーソルを合わせると、その種の写真を順に見せる（最大 8 枚）。
 * 2 枚の img を重ね、次の写真を読み込んでから opacity で切り替える
 */
function setupCycling(content, flat) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  let timer = null;
  let active = null;
  const stop = () => {
    clearTimeout(timer);
    if (!active) return;
    const { el, c } = active;
    const [a, b] = el.querySelectorAll(".c-img");
    a.src = c.photos[0].photo_url;
    b.classList.remove("show");
    el.querySelectorAll(".c-dots i").forEach((d, k) => d.classList.toggle("on", k === 0));
    active = null;
  };
  const step = () => {
    const { el, c } = active;
    const count = Math.min(c.photos.length, 8);
    active.k = (active.k + 1) % count;
    const k = active.k;
    const url = c.photos[k].photo_url;
    const pre = new Image();
    pre.onload = () => {
      if (!active || active.el !== el) return;
      const [a, b] = el.querySelectorAll(".c-img");
      // 上の b が見えていれば下の a に次を入れて b を消す。見えていなければ b に入れて出す
      if (b.classList.contains("show")) { a.src = url; b.classList.remove("show"); } else { b.src = url; b.classList.add("show"); }
      el.querySelectorAll(".c-dots i").forEach((d, j) => d.classList.toggle("on", j === k));
      timer = setTimeout(step, 1100);
    };
    pre.src = url;
  };
  content.onpointerover = (e) => {
    if (!fine.matches || reduce.matches) return;
    const el = e.target.closest(".zc");
    if (!el || active?.el === el) return;
    stop();
    const c = flat[Number(el.dataset.i)];
    if (!c || c.photos.length < 2) return;
    active = { el, c, k: 0 };
    // 通りすぎただけで切り替わらないよう、少し待ってから始める
    timer = setTimeout(step, 450);
  };
  content.onpointerout = (e) => {
    if (active && !active.el.contains(e.relatedTarget)) stop();
  };
}

// ---- 外枠 -----------------------------------------------------------------

const SORTS = {
  gallery: [["new", "新しい順"], ["old", "古い順"], ["month", "月ごと（季節）"]],
  zukan: [["kind", "なかまごと"], ["order", "目ごと"], ["family", "科ごと"], ["genus", "属ごと"], ["count", "記録の多い順"], ["kana", "五十音順"]],
};
const sortState = { gallery: "new", zukan: "kind" };

/**
 * page: "gallery" | "zukan"、visible: 絞り込み後の features
 * actions: { onOpen(list, index, label), onShowOnMap(sci) }
 */
export function renderGallery(root, page, visible, actions) {
  if (!root.querySelector(".g-head")) {
    root.innerHTML = `
      <div class="g-inner">
        <header class="g-head">
          <h1 class="g-title"></h1><p class="g-count"></p>
          <label class="g-sort"><span class="sr">並べ方</span><select></select></label>
        </header>
        <div class="g-content"></div>
      </div>`;
    root.querySelector("select").addEventListener("change", (e) => { sortState[root._page] = e.target.value; root._redraw(); root.scrollTop = 0; });
    root._scrubber = createScrubber(root);
  }
  root._page = page;
  root._redraw = () => {
    const sort = sortState[page];
    root.querySelector("select").innerHTML = SORTS[page].map(([v, l]) => `<option value="${v}" ${v === sort ? "selected" : ""}>${l}</option>`).join("");
    const content = root.querySelector(".g-content");
    content.className = `g-content is-${page}`;
    let marks = [];
    if (page === "gallery") {
      const items = galleryItems(visible, sort === "old" ? "old" : "new");
      root.querySelector(".g-title").textContent = "写真";
      root.querySelector(".g-count").innerHTML = `<span class="num">${items.length.toLocaleString()}</span>枚`;
      if (items.length) marks = renderPhotos(content, items, { sort, onOpen: actions.onOpen });
      else content.innerHTML = `<p class="empty">条件に合う写真はありません。左の条件を外すと、写真が表示されます。</p>`;
    } else {
      const cards = speciesCards(visible, sort === "kana" ? "kana" : "count");
      const withPhoto = cards.filter((c) => c.photos.length).length;
      root.querySelector(".g-title").textContent = "キャンパス図鑑";
      root.querySelector(".g-count").innerHTML = `<span class="num">${cards.length.toLocaleString()}</span>種（写真あり ${withPhoto.toLocaleString()}種）`;
      const level = sort === "count" ? null : sort;
      if (cards.length) marks = renderZukan(content, cards, { level, onOpen: actions.onOpen, onShowOnMap: actions.onShowOnMap });
      else content.innerHTML = `<p class="empty">条件に合う種はありません。左の条件を外すと、種が表示されます。</p>`;
    }
    root._scrubber.setMarks(marks);
  };
  root._redraw();
}
