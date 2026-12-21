// 写真・図鑑の右端に出す、独自のスクロールバー。
// 年や月・まとまりの目盛りを並べ、つまみをドラッグすると、いまの位置の名前を吹き出しで見せながら移動する。
// 目盛りを押すとそこへ飛ぶ。キーボードでは ↑↓ で前後のまとまりへ、Home / End で先頭・最後へ。

const TICK_GAP = 20; // 目盛りの文字どうしをこれより近づけない（px）

/**
 * scroller: スクロールする要素（写真・図鑑のページ）
 * 返り値: { setMarks(marks) }。marks: [{ el: 見出しの要素, label: 吹き出しの文字, tick: 目盛りの文字 or null }]
 */
export function createScrubber(scroller) {
  const bar = document.createElement("div");
  bar.className = "scrub";
  bar.tabIndex = 0;
  bar.setAttribute("role", "scrollbar");
  bar.setAttribute("aria-controls", scroller.id || "");
  bar.setAttribute("aria-orientation", "vertical");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-label", "ページの位置（↑↓ で前後のまとまりへ）");
  bar.innerHTML = `<div class="scrub-rail" aria-hidden="true"></div><div class="scrub-ticks" aria-hidden="true"></div>
    <div class="scrub-thumb" aria-hidden="true"></div><div class="scrub-bubble" aria-hidden="true" hidden></div>`;
  scroller.append(bar);
  const ticksEl = bar.querySelector(".scrub-ticks");
  const thumb = bar.querySelector(".scrub-thumb");
  const bubble = bar.querySelector(".scrub-bubble");

  let marks = [];
  let pos = []; // marks の見出しの位置（スクロール量）
  let dragging = false;
  let hideTimer = null;

  const maxScroll = () => Math.max(1, scroller.scrollHeight - scroller.clientHeight);
  const trackH = () => bar.clientHeight;
  const offsetOf = (el) => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  /** スクロール量 y のときに見えているまとまり */
  const indexAt = (y) => {
    let k = -1;
    for (let i = 0; i < pos.length; i++) if (pos[i] <= y + 12) k = i;
    return Math.max(0, k);
  };

  function layout() {
    const usable = marks.length > 0 && scroller.scrollHeight > scroller.clientHeight + 40;
    bar.hidden = scroller.scrollHeight <= scroller.clientHeight + 4;
    pos = marks.map((m) => offsetOf(m.el));
    const h = trackH();
    let last = -Infinity;
    ticksEl.innerHTML = usable ? marks.map((m, i) => {
      const top = Math.min(1, pos[i] / maxScroll()) * h;
      if (m.tick && top - last >= TICK_GAP) {
        last = top;
        return `<button type="button" class="scrub-tick" style="top:${top}px" data-i="${i}" tabindex="-1">${m.tick.replace(/[&<>"]/g, "")}</button>`;
      }
      return `<i class="scrub-dot" style="top:${top}px"></i>`;
    }).join("") : "";
    update();
  }

  function update() {
    const r = scroller.scrollTop / maxScroll();
    const h = trackH() - thumb.offsetHeight;
    thumb.style.transform = `translateY(${Math.max(0, Math.min(1, r)) * h}px)`;
    bar.setAttribute("aria-valuenow", String(Math.round(r * 100)));
    const m = marks[indexAt(scroller.scrollTop)];
    bar.setAttribute("aria-valuetext", m ? m.label : `${Math.round(r * 100)}%`);
    return m;
  }

  function showBubble(y, text) {
    if (!text) { bubble.hidden = true; return; }
    bubble.textContent = text;
    bubble.hidden = false;
    bubble.style.transform = `translateY(${Math.max(0, Math.min(trackH() - 34, y - 17))}px)`;
  }

  // スクロールしたとき: つまみを動かし、少しの間だけ位置の名前を出す
  scroller.addEventListener("scroll", () => {
    const m = update();
    bar.classList.add("active");
    if (!dragging && m) showBubble(thumb.getBoundingClientRect().top - bar.getBoundingClientRect().top + thumb.offsetHeight / 2, m.label);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!dragging) { bar.classList.remove("active"); bubble.hidden = true; } }, 900);
  }, { passive: true });

  const ratioAt = (clientY) => {
    const r = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientY - r.top - thumb.offsetHeight / 2) / (r.height - thumb.offsetHeight)));
  };
  const scrollToRatio = (ratio) => { scroller.scrollTop = ratio * maxScroll(); };

  bar.addEventListener("pointerdown", (e) => {
    const tick = e.target.closest(".scrub-tick");
    if (tick) { e.preventDefault(); scroller.scrollTop = pos[Number(tick.dataset.i)] - 8; return; }
    e.preventDefault();
    dragging = true;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add("active", "dragging");
    scrollToRatio(ratioAt(e.clientY));
  });
  bar.addEventListener("pointermove", (e) => {
    const r = bar.getBoundingClientRect();
    const y = e.clientY - r.top;
    if (dragging) scrollToRatio(ratioAt(e.clientY));
    // 指している位置のまとまりの名前を出す（マウスで重ねたときも）
    const m = marks[indexAt(ratioAt(e.clientY) * maxScroll())];
    if (dragging || e.pointerType === "mouse") showBubble(y, m?.label);
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove("dragging");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { bar.classList.remove("active"); bubble.hidden = true; }, 700);
  };
  bar.addEventListener("pointerup", end);
  bar.addEventListener("pointercancel", end);
  bar.addEventListener("pointerleave", () => { if (!dragging) bubble.hidden = true; });

  bar.addEventListener("keydown", (e) => {
    const i = indexAt(scroller.scrollTop);
    const go = (k) => { e.preventDefault(); if (marks[k]) scroller.scrollTop = pos[k] - 8; };
    if (e.key === "ArrowDown" || e.key === "PageDown") marks.length ? go(Math.min(marks.length - 1, i + 1)) : (scroller.scrollTop += scroller.clientHeight * 0.8);
    else if (e.key === "ArrowUp" || e.key === "PageUp") {
      // 見出しの途中にいるときは、まずそのまとまりの頭へ
      const k = pos[i] < scroller.scrollTop - 20 ? i : i - 1;
      marks.length ? go(Math.max(0, k)) : (scroller.scrollTop -= scroller.clientHeight * 0.8);
    } else if (e.key === "Home") { e.preventDefault(); scroller.scrollTop = 0; }
    else if (e.key === "End") { e.preventDefault(); scroller.scrollTop = scroller.scrollHeight; }
  });

  const ro = new ResizeObserver(() => layout());
  ro.observe(scroller);
  window.addEventListener("resize", layout);

  return {
    setMarks(next) {
      marks = next.filter((m) => m.el);
      requestAnimationFrame(() => {
        layout();
        // 中身の大きさが変わったら（ページの切り替えや並べ替え）目盛りを置き直す
        ro.disconnect();
        ro.observe(scroller);
        const inner = scroller.firstElementChild;
        if (inner) ro.observe(inner);
      });
    },
  };
}
