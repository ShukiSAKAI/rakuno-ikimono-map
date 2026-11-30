// フローティングパネル: 見出しをドラッグして移動、ボタンで折りたたみ。位置と開閉は保存する。
// スマホ幅では下からのシートとして扱い、ドラッグは無効（同時に開くのは 1 つ）。

const MOBILE = window.matchMedia("(max-width: 640px)");
const MARGIN = 8;
const KEY = (id) => `panel:${id}`;

const store = {
  get(id) { try { return JSON.parse(localStorage.getItem(KEY(id)) ?? "null"); } catch { return null; } },
  set(id, v) { try { localStorage.setItem(KEY(id), JSON.stringify(v)); } catch { /* 保存できなくても動作は続ける */ } },
  clear(id) { try { localStorage.removeItem(KEY(id)); } catch { /* noop */ } },
};

function setOpen(panel, open) {
  panel.classList.toggle("collapsed", !open);
  panel.querySelector(".panel-toggle").setAttribute("aria-expanded", String(open));
  panel.querySelector(".panel-toggle").setAttribute("aria-label", `${panel.dataset.title}を${open ? "たたむ" : "開く"}`);
}

function clampInto(panel, left, top) {
  const r = panel.getBoundingClientRect();
  const maxLeft = window.innerWidth - Math.min(r.width, 120) - MARGIN;
  const maxTop = window.innerHeight - 44 - MARGIN;
  return { left: Math.max(MARGIN - r.width + 120, Math.min(left, maxLeft)), top: Math.max(MARGIN, Math.min(top, maxTop)) };
}

function place(panel, pos) {
  if (!pos || MOBILE.matches) {
    panel.style.left = panel.style.top = panel.style.right = panel.style.bottom = panel.style.maxHeight = "";
    panel.classList.remove("moved");
    return;
  }
  const { left, top } = clampInto(panel, pos.left, pos.top);
  Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto", maxHeight: `${window.innerHeight - top - MARGIN}px` });
  panel.classList.add("moved");
}

function save(panel, patch) {
  store.set(panel.id, { ...(store.get(panel.id) ?? {}), ...patch });
}

let topZ = 3;

function enableDrag(panel) {
  const head = panel.querySelector(".panel-head");
  let start = null;
  // 重なったときは最後に触ったパネルを前面に
  panel.addEventListener("pointerdown", () => { if (!MOBILE.matches) panel.style.zIndex = String(++topZ); });
  head.addEventListener("pointerdown", (e) => {
    if (MOBILE.matches || e.button !== 0 || e.target.closest("button")) return;
    const r = panel.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    start.moved = true;
    panel.classList.add("dragging");
    place(panel, { left: start.left + dx, top: start.top + dy });
  });
  const end = () => {
    if (!start) return;
    if (start.moved) {
      const r = panel.getBoundingClientRect();
      save(panel, { left: r.left, top: r.top });
    }
    panel.classList.remove("dragging");
    start = null;
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
  // キーボード: 見出しにフォーカスして矢印キーで移動
  head.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || MOBILE.matches || e.target !== head) return;
    e.preventDefault();
    const r = panel.getBoundingClientRect();
    const step = e.shiftKey ? 40 : 10;
    place(panel, { left: r.left + d[0] * step, top: r.top + d[1] * step });
    const n = panel.getBoundingClientRect();
    save(panel, { left: n.left, top: n.top });
  });
}

/** defaults: { [panelId]: { open: boolean, openWide?: boolean } } openWide は 1100px 以上での初期値 */
export function setupPanels(defaults) {
  const panels = [...document.querySelectorAll(".panel")];
  const wide = window.matchMedia("(min-width: 1100px)").matches;
  for (const panel of panels) {
    const saved = store.get(panel.id);
    const d = defaults[panel.id] ?? { open: true };
    const open = MOBILE.matches ? false : saved?.open ?? (wide ? d.openWide ?? d.open : d.open);
    setOpen(panel, open);
    if (saved?.left != null) place(panel, saved);
    enableDrag(panel);
    panel.querySelector(".panel-toggle").addEventListener("click", () => {
      const next = panel.classList.contains("collapsed");
      if (next && MOBILE.matches) panels.forEach((p) => p !== panel && setOpen(p, false));
      setOpen(panel, next);
      if (!MOBILE.matches) save(panel, { open: next });
    });
    // スマホでは見出し全体がタップ領域
    panel.querySelector(".panel-head").addEventListener("click", (e) => {
      if (MOBILE.matches && !e.target.closest("button")) panel.querySelector(".panel-toggle").click();
    });
  }
  window.addEventListener("resize", () => panels.forEach((p) => place(p, store.get(p.id)?.left != null ? store.get(p.id) : null)));
  MOBILE.addEventListener("change", () => panels.forEach((p) => {
    place(p, store.get(p.id)?.left != null ? store.get(p.id) : null);
    if (MOBILE.matches) setOpen(p, false);
  }));

  return {
    reset() {
      for (const p of panels) {
        store.clear(p.id);
        place(p, null);
        const d = defaults[p.id] ?? { open: true };
        setOpen(p, MOBILE.matches ? false : wide ? d.openWide ?? d.open : d.open);
      }
    },
  };
}
