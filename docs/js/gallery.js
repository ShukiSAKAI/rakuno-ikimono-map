// ギャラリー（写真）と図鑑（種ごとのカード）
import { galleryItems, groupByMonth, speciesCards, countByClass, UNCLASSIFIED } from "./model.js";
import { colorFor } from "./map.js";

const CHUNK = 160; // 一度に描くタイル数。下までスクロールしたら続きを描く

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const nameOf = (p) => p.common_name || p.scientific_name || UNCLASSIFIED;
const matches = (q) => (p) => !q || [p.common_name, p.scientific_name, p.class_common, p.family_common]
  .some((v) => (v ?? "").toLowerCase().includes(q));

/**
 * 写真タイルの大きさ。ID から決めるので、並べ替えても同じ写真は同じ形になる。
 * dense 配置と組み合わせて、四角の格子にならないリズムを作る
 */
function tileShape(id) {
  const h = (Number(id) * 2654435761) >>> 0;
  if (h % 13 === 0) return "big";
  if (h % 7 === 0) return "tall";
  if (h % 5 === 0) return "wide";
  return "";
}

const ui = { observer: null };

function setupMore(root, sentinel, drawMore) {
  ui.observer?.disconnect();
  ui.observer = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) drawMore(); }, { root, rootMargin: "800px" });
  ui.observer.observe(sentinel);
}

// ---- 写真 -----------------------------------------------------------------

function photoTile(p, i) {
  return `<button type="button" class="tile ${tileShape(p.obs_id)}" data-i="${i}" style="--ring:${colorFor(p.class_scientific ?? UNCLASSIFIED)}"
      aria-label="${esc(nameOf(p))}（${esc(p.observed_on ?? "日付不明")}）の写真を拡大">
    <img src="${esc(p.photo_url)}" alt="" loading="lazy" decoding="async" onload="this.classList.add('ld')">
    <span class="tile-cap"><span class="tile-name">${esc(nameOf(p))}</span><span class="tile-date">${esc(p.observed_on ?? "")}</span></span>
  </button>`;
}

function sectionsFor(items, sort) {
  if (sort === "month") return groupByMonth(items).map((g) => ({ title: g.month ? `${g.month}<small>月</small>` : "日付不明", items: g.items }));
  const out = [];
  for (const p of items) {
    const key = p.observed_on ? p.observed_on.slice(0, 7) : "";
    if (out.at(-1)?.key !== key) {
      const [y, m] = key.split("-");
      out.push({ key, title: key ? `${Number(m)}<small>月</small><span class="sec-year">${y}</span>` : "日付不明", items: [] });
    }
    out.at(-1).items.push(p);
  }
  return out;
}

function renderPhotos(content, items, { sort, onOpen }) {
  const sections = sectionsFor(items, sort);
  const flat = sections.flatMap((s) => s.items); // 拡大表示で前後に送る順番
  let sec = 0;
  let idx = 0;
  let offset = 0; // flat 上の位置
  content.innerHTML = "";
  const drawMore = () => {
    let budget = CHUNK;
    while (budget > 0 && sec < sections.length) {
      const s = sections[sec];
      let grid = content.querySelector(`.photo-grid[data-sec="${sec}"]`);
      if (!grid) {
        content.insertAdjacentHTML("beforeend", `<section class="g-section">
          <h3 class="sec-head">${s.title}<span class="sec-count">${s.items.length.toLocaleString()} 枚</span></h3>
          <div class="photo-grid" data-sec="${sec}"></div></section>`);
        grid = content.querySelector(`.photo-grid[data-sec="${sec}"]`);
      }
      const take = s.items.slice(idx, idx + budget);
      grid.insertAdjacentHTML("beforeend", take.map((p, k) => photoTile(p, offset + idx + k)).join(""));
      idx += take.length;
      budget -= take.length;
      if (idx >= s.items.length) { offset += s.items.length; sec += 1; idx = 0; }
    }
  };
  content.onclick = (e) => {
    const t = e.target.closest(".tile");
    if (t) onOpen(flat, Number(t.dataset.i), "写真");
  };
  drawMore();
  return drawMore;
}

// ---- 図鑑 -----------------------------------------------------------------

function monthStrip(months) {
  const max = Math.max(1, ...months);
  return `<span class="m-strip" aria-label="観測月: ${months.map((n, i) => (n ? `${i + 1}月 ${n}件` : "")).filter(Boolean).join("、")}">
    ${months.map((n, i) => `<span class="m-cell${n ? "" : " zero"}" style="--h:${n ? 0.25 + 0.75 * (n / max) : 0.12}" title="${i + 1}月 ${n} 件"></span>`).join("")}
  </span><span class="m-axis" aria-hidden="true"><span>1</span><span>6</span><span>12</span></span>`;
}

function card(c, i, icons) {
  const cover = c.photos[0];
  const icon = icons[c.class_scientific];
  const photo = cover
    ? `<img class="c-img a" src="${esc(cover.photo_url)}" alt="" loading="lazy" decoding="async" onload="this.classList.add('ld')"><img class="c-img b" alt="" aria-hidden="true">`
    : `<span class="c-noimg">${icon ? `<img src="${esc(icon)}" alt="">` : ""}<span>写真なし</span></span>`;
  const dots = c.photos.length > 1
    ? `<span class="c-dots" aria-hidden="true">${c.photos.slice(0, 8).map((_, k) => `<i class="${k === 0 ? "on" : ""}"></i>`).join("")}</span>` : "";
  return `<article class="z-card" data-i="${i}" style="--ring:${colorFor(c.class_scientific)}">
    <button type="button" class="zc-photo" ${cover ? "" : "disabled"} aria-label="${esc(c.common_name || c.scientific_name)}の写真を見る（${c.photos.length} 枚）">
      ${photo}${dots}
      ${icon ? `<span class="c-badge"><img src="${esc(icon)}" alt=""></span>` : `<span class="c-badge dot"></span>`}
      ${c.photos.length ? `<span class="c-num">${c.photos.length} 枚</span>` : ""}
    </button>
    <div class="c-body">
      <h4 class="c-name">${esc(c.common_name || c.scientific_name)}</h4>
      <p class="c-sci">${esc(c.scientific_name)}</p>
      <dl class="c-facts">
        <div><dt>観測</dt><dd>${c.count.toLocaleString()} 件</dd></div>
        <div><dt>初記録</dt><dd>${esc(c.first ?? "不明")}</dd></div>
      </dl>
      <div class="c-months">${monthStrip(c.months)}</div>
      <button type="button" class="c-map link">地図でこの種を見る</button>
    </div>
  </article>`;
}

function renderZukan(content, cards, { sort, icons, onOpen, onShowOnMap }) {
  const groups = [];
  for (const c of cards) {
    const key = sort === "class" ? c.class_scientific : "all";
    if (groups.at(-1)?.key !== key) groups.push({ key, label: c.class_common, cards: [] });
    groups.at(-1).cards.push(c);
  }
  let gi = 0;
  let ci = 0;
  let n = 0;
  content.innerHTML = "";
  const drawMore = () => {
    let budget = CHUNK;
    while (budget > 0 && gi < groups.length) {
      const g = groups[gi];
      let grid = content.querySelector(`.z-grid[data-g="${gi}"]`);
      if (!grid) {
        const head = sort === "class"
          ? `<h3 class="sec-head z-head">${icons[g.key] ? `<img src="${esc(icons[g.key])}" alt="">` : `<span class="z-dot" style="background:${colorFor(g.key)}"></span>`}${esc(g.label)}<span class="sec-count">${g.cards.length} 種</span></h3>`
          : "";
        content.insertAdjacentHTML("beforeend", `<section class="g-section">${head}<div class="z-grid" data-g="${gi}"></div></section>`);
        grid = content.querySelector(`.z-grid[data-g="${gi}"]`);
      }
      const take = g.cards.slice(ci, ci + budget);
      grid.insertAdjacentHTML("beforeend", take.map((c) => card(c, n++, icons)).join(""));
      ci += take.length;
      budget -= take.length;
      if (ci >= g.cards.length) { gi += 1; ci = 0; }
    }
  };
  const flat = groups.flatMap((g) => g.cards);
  content.onclick = (e) => {
    const el = e.target.closest(".z-card");
    if (!el) return;
    const c = flat[Number(el.dataset.i)];
    if (e.target.closest(".c-map")) onShowOnMap(c.scientific_name);
    else if (e.target.closest(".zc-photo") && c.photos.length) onOpen(c.photos, 0, "同じ種の写真");
  };
  setupCycling(content, flat);
  drawMore();
  return drawMore;
}

/**
 * カーソルを合わせると、その種の写真を順に見せる（最大 8 枚）。
 * 2 枚の img を重ね、次の写真を読み込んでから opacity でクロスフェードする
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
    el.classList.remove("cycling");
    const [a, b] = el.querySelectorAll(".c-img");
    a.src = c.photos[0].photo_url;
    b.classList.remove("show");
    el.querySelectorAll(".c-dots i").forEach((d, k) => d.classList.toggle("on", k === 0));
    active = null;
  };
  const step = () => {
    const { el, c } = active;
    const n = Math.min(c.photos.length, 8);
    active.k = (active.k + 1) % n;
    const k = active.k;
    const url = c.photos[k].photo_url;
    const pre = new Image();
    pre.onload = () => {
      if (!active || active.el !== el) return;
      const [a, b] = el.querySelectorAll(".c-img");
      // 上の b が見えていれば下の a に次を入れて b を消す。見えていなければ b に入れて出す
      if (b.classList.contains("show")) { a.src = url; b.classList.remove("show"); }
      else { b.src = url; b.classList.add("show"); }
      el.querySelectorAll(".c-dots i").forEach((d, j) => d.classList.toggle("on", j === k));
      timer = setTimeout(step, 1100);
    };
    pre.src = url;
  };
  content.onpointerover = (e) => {
    if (!fine.matches || reduce.matches) return;
    const el = e.target.closest(".z-card");
    if (!el || active?.el === el) return;
    stop();
    const c = flat[Number(el.dataset.i)];
    if (!c || c.photos.length < 2) return;
    active = { el, c, k: 0 };
    el.classList.add("cycling");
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
  zukan: [["class", "分類ごと"], ["count", "観測の多い順"], ["kana", "五十音順"]],
};
const sortState = { gallery: "new", zukan: "class" };

/**
 * page: "gallery" | "zukan"、visible: 絞り込み後の features
 * actions: { onOpen(list, index, label), onShowOnMap(sci), onPickClass(cls), activeClass }
 */
export function renderGallery(root, page, visible, icons, actions) {
  if (!root.querySelector(".g-bar")) {
    root.innerHTML = `
      <div class="g-inner">
        <header class="g-bar">
          <div class="g-heading"><h2 class="g-title"></h2><p class="g-count" aria-live="polite"></p></div>
          <div class="g-tools">
            <input type="search" class="search g-search" placeholder="和名・学名・科で検索" aria-label="ギャラリーを検索">
            <label class="g-sort"><span class="sr">並べ替え</span><select></select></label>
          </div>
        </header>
        <div class="g-classes" role="group" aria-label="綱で絞り込む"></div>
        <div class="g-content"></div>
        <div class="g-sentinel" aria-hidden="true"></div>
      </div>`;
    root.querySelector(".g-search").addEventListener("input", () => root._redraw());
    root.querySelector("select").addEventListener("change", (e) => { sortState[root._page] = e.target.value; root._redraw(); });
  }
  root._page = page;
  root._redraw = () => {
    const q = root.querySelector(".g-search").value.trim().toLowerCase();
    const sort = sortState[page];
    const sel = root.querySelector("select");
    sel.innerHTML = SORTS[page].map(([v, l]) => `<option value="${v}" ${v === sort ? "selected" : ""}>${l}</option>`).join("");
    const content = root.querySelector(".g-content");
    content.className = `g-content is-${page}`;
    let drawMore;
    if (page === "gallery") {
      const items = galleryItems(visible, sort === "old" ? "old" : "new").filter(matches(q));
      root.querySelector(".g-title").textContent = "写真";
      root.querySelector(".g-count").textContent = `${items.length.toLocaleString()} 枚の写真`;
      drawMore = items.length ? renderPhotos(content, items, { sort, onOpen: actions.onOpen }) : null;
      if (!items.length) content.innerHTML = `<p class="empty">条件に合う写真はありません。検索語を変えるか、上の条件を外してください。</p>`;
    } else {
      const cards = speciesCards(visible, sort).filter((c) => matches(q)(c));
      const withPhoto = cards.filter((c) => c.photos.length).length;
      root.querySelector(".g-title").textContent = "キャンパス図鑑";
      root.querySelector(".g-count").textContent = `${cards.length.toLocaleString()} 種（写真あり ${withPhoto.toLocaleString()} 種）`;
      drawMore = cards.length ? renderZukan(content, cards, { sort, icons, onOpen: actions.onOpen, onShowOnMap: actions.onShowOnMap }) : null;
      if (!cards.length) content.innerHTML = `<p class="empty">条件に合う種はありません。検索語を変えるか、上の条件を外してください。</p>`;
    }
    if (drawMore) setupMore(root, root.querySelector(".g-sentinel"), drawMore);
    else ui.observer?.disconnect();
  };

  // 綱のクイック絞り込み
  const classes = countByClass(visible);
  root.querySelector(".g-classes").innerHTML = classes.map((r) => `
    <button type="button" class="g-chip" data-class="${esc(r.key)}" aria-pressed="${actions.activeClass === r.key}">
      ${icons[r.key] ? `<img src="${esc(icons[r.key])}" alt="">` : `<span class="z-dot" style="background:${colorFor(r.key)}"></span>`}
      ${esc(r.label)}<span class="n">${r.count}</span></button>`).join("");
  root.querySelectorAll(".g-chip").forEach((b) => b.addEventListener("click", () => actions.onPickClass(b.dataset.class)));
  root._redraw();
}
