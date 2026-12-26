// The desk: draws pages, and turns the mouse, pen, touch and keyboard into changes.
import { el, icon, menu, toast } from "./ui.js";
import { call } from "./engine.js";

const GAP = 18, NS = "http://www.w3.org/2000/svg";
export const MARK = ["highlight", "underline", "strike", "squiggly"];
const TEXTISH = ["select", "comment", ...MARK];
const LINES = ["line", "arrow", "measure"];
const isDrag = (t) => ["rectangle", "ellipse", ...LINES, "text box", "add text", "redact", "crop", "link", "sigbox"].includes(t) || t.startsWith("f_");
const FIXED = ["Highlight", "Underline", "StrikeOut", "Squiggly", "Text"];      // comments without corners to pull
const mul = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const inv = (m) => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
const box = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const inside = (r, p, n = 0) => p[0] >= r[0] - n && p[0] <= r[2] + n && p[1] >= r[1] - n && p[1] <= r[3] + n;
const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const toLine = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const distance = (a, b) => {
  const n = Math.hypot(a[0] - b[0], a[1] - b[1]) / 72;
  return `${(n * 2.54).toFixed(2)} cm (${n.toFixed(2)} in)`;
};
const smooth = (s) => {
  let p = [s[0]];
  for (const q of s) if (Math.hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]) > .35) p.push(q);
  if (p.length < 4) return p.length > 1 ? p : s;
  for (let k = 0; k < 2; k++) p = p.map((q, n) => (n && n < p.length - 1 ? [(p[n - 1][0] + 2 * q[0] + p[n + 1][0]) / 4, (p[n - 1][1] + 2 * q[1] + p[n + 1][1]) / 4] : q));
  return p;
};

export class Canvas {
  /** on: {picked, menu, placed, page, editing, author} – what the window wants to hear about. */
  constructor(id, state, on) {
    Object.assign(this, { id, on, state: null, zoom: 1, fit: "width", double: false, night: false, cur: 0, tool: "select", style: {}, geo: [], live: new Map(), data: new Map(), chars: new Map(),
      hits: [], hit: -1, sel: null, textSel: null, hover: null, drag: null, strokes: [], ghost: null, showFields: false, arrange: false, deep: false, editor: null, field: null, faces: new Map() });
    this.sheets = el("div.sheets");
    this.root = el("div.desk", { tabIndex: 0, role: "region", "aria-label": "Pages" }, this.sheets);
    const r = this.root;
    r.addEventListener("scroll", () => this.scrolled(), { passive: true });
    r.addEventListener("pointerdown", (e) => this.down(e));
    r.addEventListener("pointermove", (e) => this.move(e));
    r.addEventListener("pointerup", (e) => this.up(e));
    r.addEventListener("pointercancel", () => { clearTimeout(this.press_); this.drag = this.tap = null; this.holding = false; this.paint(); });
    r.addEventListener("touchstart", (e) => this.fingers(e), { passive: false });
    r.addEventListener("touchmove", (e) => this.fingers(e), { passive: false });
    r.addEventListener("touchend", (e) => this.lifted(e), { passive: false });
    r.addEventListener("touchcancel", () => { this.pinch = null; });
    r.addEventListener("input", () => this.touch && this.reveal());
    r.addEventListener("pointerleave", () => { if (!this.drag) { this.ghost = this.hover = null; this.paint(); } });
    r.addEventListener("dblclick", (e) => !this.touch && this.double_(e));
    r.addEventListener("contextmenu", (e) => this.context(e));
    r.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    r.addEventListener("keydown", (e) => this.key(e));
    r.addEventListener("copy", (e) => { const t = this.selectedText(); if (t && !this.typing()) { e.clipboardData.setData("text/plain", t); e.preventDefault(); toast.say("Copied", null, null, 1500); } });
    this.sizer = new ResizeObserver(() => { if (this.typing()) this.reveal(); else if (this.root.clientWidth) this.setFit(this.fit); });
    this.sizer.observe(r);
    this.apply(state);
  }
  destroy() { this.sizer.disconnect(); this.dead = true; for (const f of this.faces.values()) if (f) document.fonts.delete(f); this.root.remove(); }

  async do(name, args = {}) {
    try { return await call(name, { doc: this.id, ...args }); } catch (e) { toast.fail(e); return undefined; }
  }

  // ------------------------------------------------------------ keeping up with the document
  apply(s) {
    const old = this.state;
    this.state = s;
    this.pages = s.changed === null || !old ? Array.from({ length: s.count }, (_, i) => s.pages[i]) : this.pages.map((p, i) => s.pages[i] ?? p);
    const gone = s.changed === null ? [...Array(Math.max(s.count, old?.count ?? 0)).keys()] : s.changed;
    for (const i of gone) { this.data.delete(i); this.chars.delete(i); const l = this.live.get(i); if (l) l.stale = true; }
    if (s.changed === null) { this.textSel = null; this.hover = null; }
    this.keep = this.sel && gone.includes(this.sel.d.page) ? this.sel : null;
    this.layout();
    this.refresh();
  }
  get scale() { return this.zoom * 96 / 72; }

  layout() {
    const s = this.scale, W = this.root.clientWidth;
    let y = GAP, full = W;
    this.geo = [];
    const rows = [], per = this.double ? 2 : 1;
    for (let i = 0; i < this.pages.length; i += per) {
      const row = this.pages.slice(i, i + per), w = row.reduce((a, p) => a + p[0] * s, 0) + GAP * (row.length - 1);
      rows.push([row, w]); full = Math.max(full, w + 2 * GAP);
    }
    for (const [row, w] of rows) {
      let x = (full - w) / 2;
      for (const p of row) { this.geo.push({ x, y, w: p[0] * s, h: p[1] * s }); x += p[0] * s + GAP; }
      y += Math.max(...row.map((p) => p[1] * s)) + GAP;
    }
    this.sheets.style.width = full + "px";
    this.sheets.style.height = y + 50 + "px";
    for (const [i, l] of this.live) {
      if (i >= this.geo.length) { l.div.remove(); this.live.delete(i); } else this.place(i, l);
    }
  }
  place(i, l) {
    const g = this.geo[i];
    Object.assign(l.div.style, { left: g.x + "px", top: g.y + "px", width: g.w + "px", height: g.h + "px" });
    if (l.part) {
      const k = this.scale / l.partScale;
      Object.assign(l.pic.style, { left: l.part[0] * k + "px", top: l.part[1] * k + "px", width: (l.part[2] - l.part[0]) * k + "px", height: (l.part[3] - l.part[1]) * k + "px" });
    } else Object.assign(l.pic.style, { left: 0, top: 0, width: "100%", height: "100%" });
  }
  visible() {
    const t = this.root.scrollTop, b = t + this.root.clientHeight, out = [];
    for (let i = 0; i < this.geo.length; i++) { const g = this.geo[i]; if (g.y > b) break; if (g.y + g.h >= t) out.push(i); }
    return out;
  }
  setZoom(z, at) {
    this.commit();
    const r = this.root, o = r.getBoundingClientRect(), p = at ?? { x: r.clientWidth / 2, y: r.clientHeight * .4 };
    const i = this.nearest(p.x + r.scrollLeft, p.y + r.scrollTop), g = this.geo[i];
    const fx = g ? (p.x + r.scrollLeft - g.x) / g.w : 0, fy = g ? (p.y + r.scrollTop - g.y) / g.h : 0;
    this.zoom = clamp(z, .1, 8);
    this.layout();
    if (g) { const n = this.geo[i]; r.scrollLeft = n.x + fx * n.w - p.x; r.scrollTop = n.y + fy * n.h - p.y; }
    this.refresh();
    void o;
  }
  setFit(kind) {
    this.fit = kind;
    if (!kind || !this.root.clientWidth || !this.pages.length) { this.layout(); this.refresh(); return; }
    const i = this.cur, step = this.double ? 2 : 1, row = this.pages.slice(i - i % step, i - i % step + step);
    const w = row.reduce((a, p) => a + p[0], 0) * 96 / 72, h = Math.max(...row.map((p) => p[1])) * 96 / 72;
    let z = (this.root.clientWidth - GAP * (step + 1)) / w;
    if (kind === "page") z = Math.min(z, (this.root.clientHeight - 2 * GAP) / h);
    else if (this.root.clientWidth > 700) z = Math.min(z, 1.6);
    const g = this.geo[i], f = g ? (this.root.scrollTop - g.y) / g.h : 0;
    this.zoom = clamp(z, .1, 8);
    this.layout();
    if (this.geo[i]) this.root.scrollTop = kind === "page" ? this.geo[i].y - GAP : f > 0 ? this.geo[i].y + f * this.geo[i].h : this.geo[i].y - GAP;
    this.centre(i);
    this.refresh();
  }
  setDouble(on) { this.commit(); this.double = on; this.setFit(on ? "page" : "width"); }
  setNight(on) { this.night = on; this.root.classList.toggle("night", on); for (const l of this.live.values()) l.stale = true; this.refresh(); }
  /** Puts a page in the middle when some other page is wider than the window. */
  centre(i) { const g = this.geo[i], r = this.root; if (g && g.w + 2 * GAP <= r.clientWidth + 1) r.scrollLeft = g.x + g.w / 2 - r.clientWidth / 2; }
  go(i, y = 0) {
    i = clamp(i, 0, this.geo.length - 1);
    const g = this.geo[i];
    if (!g) return;
    this.centre(i);
    this.root.scrollTop = g.y + (y ? y * this.scale - this.root.clientHeight * .3 : -GAP);
    this.refresh();
  }
  scrolled() {
    if (this.waiting) return;
    this.waiting = requestAnimationFrame(() => { this.waiting = 0; this.refresh(); });
  }
  refresh() {
    if (this.dead || !this.root.clientWidth) return;
    const mid = this.root.scrollTop + this.root.clientHeight * .4, vis = this.visible();
    const cur = vis.find((i) => this.geo[i].y + this.geo[i].h + GAP >= mid) ?? vis.at(-1) ?? 0;
    if (cur !== this.cur || this.told !== this.state) { this.cur = cur; this.told = this.state; this.on.page(cur); }
    const want = new Set(vis);
    if (vis.length) { want.add(Math.max(0, vis[0] - 1)); want.add(Math.min(this.geo.length - 1, vis.at(-1) + 1)); }
    for (const i of want) {
      if (!this.live.has(i)) {
        const pic = el("canvas"), over = document.createElementNS(NS, "svg");
        const div = el("div.page", { role: "img", "aria-label": `Page ${i + 1}` }, pic, over);
        const l = { div, pic, over };
        this.live.set(i, l); this.place(i, l); this.sheets.append(div);
      }
      this.read(i);
    }
    for (const [i, l] of this.live) if (!want.has(i) && Math.abs(i - cur) > 6) { l.div.remove(); this.live.delete(i); }
    this.order = [...vis, ...[...want].filter((i) => !vis.includes(i))];
    this.paint();
    clearTimeout(this.soon);
    this.soon = setTimeout(() => this.draw(), this.live.get(cur)?.key ? 60 : 0);
  }
  key_(i) {
    const s = this.scale * Math.min(3, devicePixelRatio || 1), g = this.geo[i], [w, h] = this.pages[i];
    if (w * h * s * s < 14e6) return { s, id: s.toFixed(3) };
    const r = this.root, q = 240, x = r.scrollLeft - g.x - 120, y = r.scrollTop - g.y - 120;
    const p = [clamp(Math.floor(x / q) * q, 0, g.w), clamp(Math.floor(y / q) * q, 0, g.h), clamp(Math.ceil((x + r.clientWidth + 240) / q) * q, 0, g.w), clamp(Math.ceil((y + r.clientHeight + 240) / q) * q, 0, g.h)];
    return { s, part: p, id: s.toFixed(3) + p };
  }
  async draw() {
    if (this.drawing) { this.again = true; return; }
    this.drawing = true;
    do {
      this.again = false;
      for (const i of this.order ?? []) {
        const l = this.live.get(i);
        if (!l || this.dead) continue;
        const k = this.key_(i), rev = this.state;
        if (l.key === k.id && !l.stale) continue;
        if (k.part && area(k.part) <= 0) continue;
        try {
          const r = await call("render", { doc: this.id, i, s: k.s, clip: k.part?.map((v) => v / this.scale), night: this.night }, true);
          if (this.dead || !this.live.has(i)) return void (this.drawing = false);
          const src = r.blob, n = r.w * r.h, px = new Uint8ClampedArray(n * 4);
          for (let a = 0, b = 0; a < n * 4; a += 4, b += 3) { px[a] = src[b]; px[a + 1] = src[b + 1]; px[a + 2] = src[b + 2]; px[a + 3] = 255; }
          l.pic.width = r.w; l.pic.height = r.h;
          l.pic.getContext("2d").putImageData(new ImageData(px, r.w, r.h), 0, 0);
          l.key = k.id; l.part = k.part; l.partScale = this.scale * (k.s / (this.scale * Math.min(3, devicePixelRatio || 1)));
          l.stale = rev !== this.state && (this.state.changed === null || this.state.changed.includes(i));
          this.place(i, l);
          l.div.classList.add("drawn");
        } catch (e) { l.key = k.id; l.stale = false; toast.fail(e); }
        if (this.again) break;
      }
    } while (this.again && !this.dead);
    this.drawing = false;
  }
  /** For tests: resolves when nothing is left to draw or read. */
  async settled() {
    while (this.root.clientWidth && !this.dead) {
      clearTimeout(this.soon);
      await this.draw();
      await Promise.all([...this.data.values(), ...this.chars.values()].map((d) => d.load));
      if (!this.drawing && !this.again && (this.order ?? []).every((i) => { const l = this.live.get(i), k = this.key_(i); return !l || (k.part && area(k.part) <= 0) || (l.key === k.id && !l.stale && this.data.get(i)?.ready); })) return;
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  // ------------------------------------------------------------ what is on a page
  read(i) {
    let d = this.data.get(i);
    if (!d || (this.deep && !d.deep)) {
      d = { ...(d ?? { fields: [], annots: [], links: [] }), paras: [], images: [], deep: this.deep };
      this.data.set(i, d);
      d.load = this.do("page", { i, text: this.deep }).then((r) => {
        if (!r || this.data.get(i) !== d) return;
        Object.assign(d, { paras: [], images: [] }, r, { ready: true });
        if (this.keep?.d.page === i) this.again_(i, d);
        this.paint(i);
      });
    }
    if (!this.chars.has(i)) {
      const c = { list: [] };
      this.chars.set(i, c);
      c.load = this.do("chars", { i }).then((r) => { if (r) c.list = r; });
    }
    return d;
  }
  /** Finds the selected thing again after the page was read anew. */
  again_(i, d) {
    const { kind, d: was } = this.keep;
    this.keep = null;
    const at = was.goal ?? was.rect, m = [(at[0] + at[2]) / 2, (at[1] + at[3]) / 2];
    const found = kind === "annot" ? d.annots.find((a) => a.xref === was.xref) : kind === "field" ? d.fields.find((f) => f.xref === was.xref)
      : kind === "image" ? d.images.find((q) => Math.hypot((q.rect[0] + q.rect[2]) / 2 - m[0], (q.rect[1] + q.rect[3]) / 2 - m[1]) < 3) : null;
    this.select(found ? { kind, d: found } : null);
  }
  list(i) { return this.chars.get(i)?.list ?? []; }
  matrix(i) { return this.pages[i][2].map((v) => v * this.scale); }
  pt(i, p) { return mul(this.matrix(i), p[0], p[1]); }
  view(i, r) { return box(this.pt(i, [r[0], r[1]]), this.pt(i, [r[2], r[3]])); }
  toPage(i, p) { return mul(inv(this.matrix(i)), p[0], p[1]); }
  rectPage(i, r) { return box(this.toPage(i, [r[0], r[1]]), this.toPage(i, [r[2], r[3]])); }
  at(e) { const r = this.root.getBoundingClientRect(); return [e.clientX - r.left + this.root.scrollLeft, e.clientY - r.top + this.root.scrollTop]; }
  local(i, p) { const g = this.geo[i]; return [p[0] - g.x, p[1] - g.y]; }
  pageAt(p) { return this.geo.findIndex((g) => p[0] >= g.x && p[0] <= g.x + g.w && p[1] >= g.y && p[1] <= g.y + g.h); }
  nearest(x, y) {
    let best = 0, dist = Infinity;
    this.geo.forEach((g, i) => { const dx = Math.max(g.x - x, 0, x - g.x - g.w), dy = Math.max(g.y - y, 0, y - g.y - g.h), d = dx * dx + dy * dy; if (d < dist) { dist = d; best = i; } });
    return best;
  }
  charAt(i, v, near = true) {
    const p = this.toPage(i, v);
    let best = null, dist = Infinity;
    this.list(i).forEach((c, k) => {
      const dx = Math.max(c[1] - p[0], 0, p[0] - c[3]), dy = Math.max(c[2] - p[1], 0, p[1] - c[4]), d = dx * dx + 9 * dy * dy;
      if (d < dist) { dist = d; best = k; }
    });
    return near || dist < 9 ? best : null;
  }
  span(i) {
    if (!this.textSel) return null;
    const [a, b] = [...this.textSel].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    if (i < a[0] || i > b[0]) return null;
    return [i === a[0] ? a[1] : 0, i === b[0] ? b[1] : this.list(i).length - 1];
  }
  lines(i) {
    const s = this.span(i), rows = new Map();
    if (!s) return [];
    for (const c of this.list(i).slice(s[0], s[1] + 1)) {
      const r = rows.get(c[5]);
      rows.set(c[5], r ? [Math.min(r[0], c[1]), Math.min(r[1], c[2]), Math.max(r[2], c[3]), Math.max(r[3], c[4])] : c.slice(1, 5));
    }
    return [...rows.values()];
  }
  range() { return this.textSel ? [Math.min(this.textSel[0][0], this.textSel[1][0]), Math.max(this.textSel[0][0], this.textSel[1][0])] : [0, -1]; }
  selectedText() {
    const [a, b] = this.range();
    let t = "";
    for (let i = a; i <= b; i++) { const s = this.span(i); for (const c of this.list(i).slice(s[0], s[1] + 1)) t += c[0] + (c[6] ? "\n" : ""); }
    return t.replace(/^\n+|\n+$/g, "");
  }
  async selectAll() {
    const n = this.pages.length;
    for (let i = 0; i < n; i++) this.read(i);
    await Promise.all([...this.chars.values()].map((c) => c.load));
    let last = n - 1;
    while (last > 0 && !this.list(last).length) last--;
    if (this.list(last).length) { this.textSel = [[0, 0], [last, this.list(last).length - 1]]; this.paint(); }
  }
  objectAt(i, v) {
    if (i < 0) return null;
    const p = this.toPage(i, v), near = 4 / this.scale, d = this.data.get(i) ?? { fields: [], annots: [], links: [], paras: [], images: [] }, t = this.tool;
    const small = (l) => l.sort((a, b) => area(a.rect) - area(b.rect))[0];
    if (["select", "comment", "edit"].includes(t)) {
      const f = [...d.fields].reverse().find((q) => inside(q.rect, p));
      if (f) return { kind: "field", d: f };
      const a = [...d.annots].reverse().find((q) => !q.reply && inside(q.rect, p, near) && this.touches(q, p, near));
      if (a) return { kind: "annot", d: a };
    }
    if (t === "edit") {
      const q = small(d.paras.filter((x) => inside(x.rect, p, near)));
      if (q) return { kind: "para", d: q };
      const m = small(d.images.filter((x) => inside(x.rect, p)));
      if (m) return { kind: "image", d: m };
    }
    const l = d.links.find((x) => inside(x.rect, p));
    return l ? { kind: "link", d: { ...l, page_: l.page, page: i } } : null;
  }
  touches(a, p, near) {
    const w = (a.width || 1) / 2 + near, v = a.vertices ?? [], r = a.rect;
    if (a.type === "Line" && v.length) return toLine(p, v[0], v[1]) <= w + 2;
    if (a.type === "Ink") return v.some((s) => s.some((q, n) => n && toLine(p, s[n - 1], q) <= w + 2));
    if (["Square", "Circle"].includes(a.type) && !a.fill && this.sel?.d.xref !== a.xref) {
      if (a.type === "Circle") {
        const rx = Math.max(1, (r[2] - r[0]) / 2), ry = Math.max(1, (r[3] - r[1]) / 2), m = Math.min(rx, ry);
        return m < w + 6 || Math.abs(Math.hypot((p[0] - r[0] - rx) / rx, (p[1] - r[1] - ry) / ry) - 1) * m <= w + 4;
      }
      return !inside(r, p, -w - 4);
    }
    return true;
  }

  // ------------------------------------------------------------ drawing on top of the page
  paint(only) { for (const i of only === undefined ? this.live.keys() : [only]) if (this.live.has(i)) this.over(i); }
  over(i) {
    const l = this.live.get(i), g = this.geo[i], out = [], d = this.data.get(i), k = this.scale;
    if (!g) return;
    const rect = (r, cls, pad = 0, extra = "") => out.push(`<rect class="${cls}" x="${r[0] - pad}" y="${r[1] - pad}" width="${Math.max(0, r[2] - r[0] + 2 * pad)}" height="${Math.max(0, r[3] - r[1] + 2 * pad)}" ${extra}/>`);
    this.hits.forEach((h, n) => { if (h.page === i) rect(this.view(i, h.rect), n === this.hit ? "hit now" : "hit", 1, 'rx="2"'); });
    for (const r of this.lines(i)) rect(this.view(i, r), "textsel");
    if (d && (this.showFields || this.tool.startsWith("f_"))) for (const f of d.fields) rect(this.view(i, f.rect), "field", 0, 'rx="2"');
    if (this.hover && this.hover.d.page === i && this.hover.kind !== "link" && !this.drag) rect(this.view(i, this.hover.d.rect), "hover", 3, 'rx="3"');
    const m = this.drag;
    if (this.sel && this.sel.d.page === i && !this.editor) {
      const v = m?.moved && m.rect ? m.rect : this.view(i, this.sel.d.rect);
      if (m?.moved && m.pic) out.push(`<image href="${m.pic}" x="${v[0]}" y="${v[1]}" width="${v[2] - v[0]}" height="${v[3] - v[1]}" preserveAspectRatio="none" opacity=".65"/>`);
      rect(v, "sel", 2);
      for (const [n, h] of Object.entries(this.handles(v))) out.push(`<circle class="handle ${n}" cx="${h[0]}" cy="${h[1]}" r="${this.touch ? 9 : 5}"/>`);
    }
    const st = this.style, col = st.color ?? "#2f8f6f", w = Math.max(1, (st.width ?? 1) * k);
    if (m?.kind === "draw" && m.page === i) {
      const a = this.pt(i, m.a), b = this.pt(i, m.b), r = box(a, b), pen = `fill="${st.fill ?? "none"}" fill-opacity=".5" stroke="${col}" stroke-width="${w}"`;
      if (this.tool === "ellipse") out.push(`<ellipse cx="${(r[0] + r[2]) / 2}" cy="${(r[1] + r[3]) / 2}" rx="${(r[2] - r[0]) / 2}" ry="${(r[3] - r[1]) / 2}" ${pen}/>`);
      else if (this.tool === "rectangle") rect(r, "", 0, pen);
      else if (LINES.includes(this.tool)) {
        out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="${w}"/>`);
        if (this.tool === "measure") out.push(`<text class="tag" x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 - 12}">${distance(m.a, m.b)}</text>`);
      } else if (this.tool === "crop") { out.push(`<path class="dim" fill-rule="evenodd" d="M0 0H${g.w}V${g.h}H0zM${r[0]} ${r[1]}H${r[2]}V${r[3]}H${r[0]}z"/>`); rect(r, "cropbox"); }
      else rect(r, this.tool === "redact" ? "redact" : "rubber");
    }
    if (this.strokes.length && this.strokePage === i) for (const s of this.strokes) {
      const p = s.map((q) => this.pt(i, q));
      if (this.tool === "polygon" && this.ghost) p.push(this.local(i, this.ghost));
      out.push(`<polyline points="${p.map((q) => q.join()).join(" ")}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${st.opacity ?? 1}"/>`);
    }
    if (this.ghost && this.pageAt(this.ghost) === i) {
      if (this.tool === "place" && st.src) { const r = this.ghostRect(i); out.push(`<image href="${st.src}" x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" opacity=".7"/>`); }
      if (this.tool === "eraser") { const p = this.local(i, this.ghost); out.push(`<circle class="rubber" cx="${p[0]}" cy="${p[1]}" r="${(st.width ?? 8) * k}"/>`); }
    }
    const html = out.join("");
    if (l.html !== html) { l.html = html; l.over.innerHTML = html; }
  }
  handles(v) {
    const { kind, d } = this.sel;
    if (kind === "annot" && FIXED.includes(d.type)) return {};
    const [x0, y0, x1, y1] = [v[0] - 2, v[1] - 2, v[2] + 2, v[3] + 2], xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
    if (kind === "para") return d.angle || this.pages[d.page][3] ? {} : { r: [x1, ym] };
    return { tl: [x0, y0], t: [xm, y0], tr: [x1, y0], r: [x1, ym], br: [x1, y1], b: [xm, y1], bl: [x0, y1], l: [x0, ym] };
  }
  handleAt(i, v) {
    if (!this.sel || this.editor || this.sel.d.page !== i) return null;
    const r = this.view(i, this.sel.d.rect), within = inside(r, v), n = !this.touch ? 9 : within ? Math.min(22, Math.max(7, Math.min(r[2] - r[0], r[3] - r[1]) / 4)) : 22;
    return Object.entries(this.handles(this.view(i, this.sel.d.rect))).find(([, h]) => Math.abs(h[0] - v[0]) < n && Math.abs(h[1] - v[1]) < n)?.[0];
  }
  ghostRect(i) { const p = this.local(i, this.ghost), w = (this.style.width_pt ?? 150) * this.scale, h = w * this.style.ratio; return [p[0] - w / 2, p[1] - h / 2, p[0] + w / 2, p[1] + h / 2]; }

  // ------------------------------------------------------------ tools and selection
  setTool(tool, style = {}) {
    this.commit();
    this.endPolygon();
    this.tool = tool; this.style = style; this.drag = this.ghost = this.hover = null;
    this.select(null);
    if (MARK.includes(tool) && this.textSel) this.markSelection();
    else if (!TEXTISH.includes(tool)) this.textSel = null;
    if (tool === "edit" && !this.deep) { this.deep = true; this.refresh(); }
    this.root.style.touchAction = this.draws() ? "none" : "";
    this.cursor(); this.paint();
  }
  select(s) { this.sel = s; this.on.picked(s); this.paint(); }
  cursor(i = -1, v) {
    const t = this.tool;
    let c = "default";
    if (t === "hand") c = this.drag ? "grabbing" : "grab";
    else if (isDrag(t) || ["polygon", "note", "place", "drawing"].includes(t)) c = "crosshair";
    else if (t === "eraser") c = "none";
    else if (MARK.includes(t)) c = "text";
    else if (v) {
      const h = this.handleAt(i, v);
      if (h) c = { tl: "nwse-resize", br: "nwse-resize", tr: "nesw-resize", bl: "nesw-resize", l: "ew-resize", r: "ew-resize" }[h] ?? "ns-resize";
      else if (this.sel?.d.page === i && inside(this.view(i, this.sel.d.rect), v)) c = this.sel.kind === "para" ? "text" : "move";
      else if (this.hover) c = this.hover.kind === "para" ? "text" : "pointer";
      else if (TEXTISH.includes(t) && this.charAt(i, v, false) !== null) c = "text";
    }
    this.root.style.cursor = c;
  }

  // ------------------------------------------------------------ fingers
  /** Tools that need the finger for themselves; two fingers still move and zoom the page. */
  draws(t = this.tool) { return isDrag(t) || MARK.includes(t) || ["drawing", "eraser"].includes(t); }
  /** Whether a finger put down here works on the page's contents instead of scrolling. */
  owns(i, v) {
    if (this.typing()) return false;
    return this.draws() || (i >= 0 && !!this.sel && this.sel.d.page === i && (!!this.handleAt(i, v) || inside(this.view(i, this.sel.d.rect), v)));
  }
  fingers(e) {
    const t = e.touches;
    if (t.length === 2) {
      e.preventDefault();
      const r = this.root.getBoundingClientRect(), x = (t[0].clientX + t[1].clientX) / 2, y = (t[0].clientY + t[1].clientY) / 2, d = Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      if (!this.pinch) {
        clearTimeout(this.press_);
        if (this.drag?.kind === "ink") this.strokes = [];
        this.drag = this.tap = null; this.holding = false; this.ghost = null;
        this.pinch = { d, x, y, zoom: this.zoom, far: false };
        return this.paint();
      }
      const p = this.pinch;
      if (Math.abs(d / p.d - 1) > .06) p.far = true;
      this.root.scrollLeft -= x - p.x; this.root.scrollTop -= y - p.y;
      p.x = x; p.y = y;
      if (p.far && !this.typing()) { this.fit = null; this.told = null; this.setZoom(p.zoom * d / p.d, { x: x - r.left, y: y - r.top }); }
    } else if ((this.own || this.holding || this.pinch) && e.type === "touchmove" && e.cancelable) e.preventDefault();
  }
  lifted(e) {
    if (!e.touches.length) this.pinch = null;
    if (this.editor?.div.contains(e.target) || this.field?.node.contains(e.target)) return;
    // otherwise the browser goes on to act out a mouse click, which takes the keyboard away from the text just opened
    if (e.cancelable) e.preventDefault();
    if (this.editor) this.editor.div.focus({ preventScroll: true });
    else if (this.field) this.field.node.focus({ preventScroll: true });
    else if (this.opening) {          // phones only show the keyboard for something focused during the tap itself
      this.catcher ??= this.root.parentNode.appendChild(el("textarea.catcher", { tabIndex: -1, "aria-hidden": "true" }));
      this.catcher.focus({ preventScroll: true });
    }
  }
  /** A finger held still: chooses the thing under it, or the word, which can then be dragged longer. */
  hold(e) {
    const p = this.at(e), i = this.pageAt(p), v = i >= 0 ? this.local(i, p) : null, o = i >= 0 ? this.objectAt(i, v) : null;
    this.tap = null;
    if (["place", "polygon", "note", "hand"].includes(this.tool)) return;
    if (!o || o.kind === "link") {
      this.selectWord(p);
      if (this.textSel) { this.holding = true; this.drag = { kind: "text", a: this.textSel[0], from: p }; navigator.vibrate?.(12); return this.paint(); }
    } else this.select(o);
    this.on.menu(e.clientX, e.clientY, o);
  }
  /** Small print is brought up to a size that can be read and touched before it is typed in. */
  enlarge(size, at) {
    if (!this.touch || size * this.scale >= 15.9) return;
    const r = this.root.getBoundingClientRect();
    this.fit = null; this.told = null;
    this.setZoom(this.zoom * 16 / (size * this.scale), { x: at[0] - r.left, y: at[1] - r.top });
  }
  /** The middle of a box on a page, on the screen. */
  spot(i, v) { const r = this.root.getBoundingClientRect(), g = this.geo[i]; return [clamp(r.left + g.x - this.root.scrollLeft + Math.min(v[0] + 40, (v[0] + v[2]) / 2), r.left, r.right), clamp(r.top + g.y - this.root.scrollTop + (v[1] + v[3]) / 2, r.top, r.bottom)]; }
  /** Keeps the place where the typing happens in sight, above the keyboard. */
  reveal() {
    const n = this.editor?.div ?? this.field?.node, r = this.root.getBoundingClientRect();
    if (!n) return;
    let c = n.getBoundingClientRect();
    const s = getSelection();
    if (this.editor && s.rangeCount && n.contains(s.anchorNode)) { const q = s.getRangeAt(0).getClientRects(); if (q.length) c = q[q.length - 1]; }
    if (c.bottom > r.bottom - 14) this.root.scrollTop += c.bottom - r.bottom + 40; else if (c.top < r.top + 10) this.root.scrollTop -= r.top - c.top + 30;
    const x = this.field ? c.left : c.right;
    if (x > r.right - 14) this.root.scrollLeft += x - r.right + 60; else if (c.left < r.left + 6) this.root.scrollLeft -= r.left - c.left + 40;
  }

  // ------------------------------------------------------------ mouse, pen and touch
  typing() { return this.editor || this.field; }
  async down(e) {
    if (this.editor?.div.contains(e.target) || this.field?.node.contains(e.target) || e.target === this.root && (e.offsetX > this.root.clientWidth || e.offsetY > this.root.clientHeight)) return;
    this.touch = e.pointerType === "touch";
    if (this.touch) {
      if (!e.isPrimary || this.pinch) return;
      const p = this.at(e), i = this.pageAt(p);
      this.own = this.owns(i, i >= 0 ? this.local(i, p) : null);
      if (!this.own) {        // a finger scrolls unless it lets go in the same place
        this.tap = e;
        clearTimeout(this.press_);
        if (!this.typing()) this.press_ = setTimeout(() => this.tap === e && this.hold(e), 480);
        return;
      }
    }
    this.root.focus({ preventScroll: true });
    if (this.typing()) { await this.commit(); if (this.tool === "edit") { return; } }
    if (e.button === 2) return;
    this.root.setPointerCapture?.(e.pointerId);
    this.press(e);
  }
  press(e) {
    const p = this.at(e), i = this.pageAt(p), v = i >= 0 ? this.local(i, p) : null, t = this.tool;
    if (e.button === 1 || t === "hand") {
      this.drag = { kind: "pan", x: e.clientX, y: e.clientY, left: this.root.scrollLeft, top: this.root.scrollTop };
      e.preventDefault(); this.cursor(); return;
    }
    if (i >= 0) {
      const h = this.handleAt(i, v);
      if (h) return this.startMove("size", i, v, h);
      if (this.sel?.d.page === i && !isDrag(t) && this.sel.kind !== "para" && inside(this.view(i, this.sel.d.rect), v)) return this.startMove("move", i, v);
    }
    if (i < 0 && !TEXTISH.includes(t)) return this.select(null);
    if (isDrag(t)) {
      const a = this.toPage(i, v);
      this.select(null);
      this.drag = { kind: "draw", page: i, a, b: a, from: v };
    } else if (t === "drawing") { this.strokes = [[this.toPage(i, v)]]; this.strokePage = i; this.drag = { kind: "ink", page: i }; }
    else if (t === "eraser") this.drag = { kind: "erase", page: i, pts: [this.toPage(i, v)] };
    else if (t === "polygon") {
      if (this.strokes.length && this.strokePage !== i) return;
      this.strokePage = i; this.strokes[0] ??= [];
      this.strokes[0].push(this.toPage(i, v)); this.paint(i);
    } else if (t === "note") this.on.placed("note", i, this.toPage(i, v));
    else if (t === "place") { this.ghost = p; this.on.placed("place", i, this.rectPage(i, this.ghostRect(i))); }
    else {
      const o = this.objectAt(i, v ?? [0, 0]);
      if (o?.kind === "field" && t === "select" && !this.arrange) { this.select(null); this.drag = { kind: "field", field: o.d }; return; }
      if (o && o.kind !== "link") { this.select(o); return this.startMove("move", i, v); }
      if (o && t === "select") { this.drag = { kind: "link", link: o.d }; return; }
      this.select(null); this.textSel = null;
      if (TEXTISH.includes(t) && (!this.touch || MARK.includes(t))) {
        const n = this.nearest(...p), k = this.charAt(n, this.local(n, p));
        if (k !== null) this.drag = { kind: "text", a: [n, k], from: p };
      }
      this.paint();
    }
  }
  startMove(kind, i, v, handle) {
    const r = this.view(i, this.sel.d.rect), l = this.live.get(i);
    let pic = null;
    if (l && !l.part && kind + this.sel.kind !== "sizepara") {
      const k = l.pic.width / this.geo[i].w, c = el("canvas", { width: Math.max(1, Math.round((r[2] - r[0]) * k)), height: Math.max(1, Math.round((r[3] - r[1]) * k)) });
      c.getContext("2d").drawImage(l.pic, -r[0] * k, -r[1] * k);
      pic = c.toDataURL();
    }
    this.drag = { kind, page: i, from: v, orig: r, rect: r, handle, pic, moved: false };
  }
  move(e) {
    if (this.pinch) return;
    if (this.tap && Math.hypot(e.clientX - this.tap.clientX, e.clientY - this.tap.clientY) > 12) { clearTimeout(this.press_); this.tap = null; }
    const p = this.at(e), d = this.drag, t = this.tool;
    this.ghost = ["place", "eraser", "polygon"].includes(t) ? p : null;
    if (!d) {
      if (this.ghost) this.paint();
      if (e.pointerType === "touch" || this.typing()) return;
      const i = this.pageAt(p), v = i >= 0 ? this.local(i, p) : null, was = this.hover;
      const o = i >= 0 && ["select", "edit", "comment"].includes(t) ? this.objectAt(i, v) : null;
      this.hover = o && this.sel?.d !== o.d ? o : null;
      this.root.title = o?.kind === "link" ? o.d.uri ?? `Go to page ${o.d.page_ + 1}` : o?.kind === "annot" && o.d.type !== "FreeText" ? o.d.text : "";
      this.cursor(i, v);
      if (was?.d !== this.hover?.d) this.paint();
      return;
    }
    if (d.kind === "pan") { this.root.scrollLeft = d.left - e.clientX + d.x; this.root.scrollTop = d.top - e.clientY + d.y; return; }
    if (d.kind === "text") {
      const n = this.nearest(...p), k = this.charAt(n, this.local(n, p)), y = p[1] - this.root.scrollTop;
      if (k !== null && (Math.abs(p[0] - d.from[0]) + Math.abs(p[1] - d.from[1]) > 3 || this.textSel)) this.textSel = [d.a, [n, k]];
      if (y > this.root.clientHeight - 24) this.root.scrollTop += 24; else if (y < 24) this.root.scrollTop -= 24;
      return this.paint();
    }
    if (d.kind === "link" || d.kind === "field") return;
    const i = d.page, g = this.geo[i];
    if (d.kind === "ink" || d.kind === "erase") {
      const all = e.getCoalescedEvents?.() ?? [];
      for (const q of all.length ? all : [e]) (d.kind === "ink" ? this.strokes[0] : d.pts).push(this.toPage(i, this.local(i, this.at(q))));
      return this.paint(i);
    }
    let v = this.local(i, p);
    if (d.kind === "draw") {
      v = [clamp(v[0], 0, g.w), clamp(v[1], 0, g.h)];
      if (e.shiftKey) {
        const dx = v[0] - d.from[0], dy = v[1] - d.from[1];
        if (LINES.includes(t)) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, n = Math.hypot(dx, dy); v = [d.from[0] + n * Math.cos(a), d.from[1] + n * Math.sin(a)]; }
        else { const n = Math.max(Math.abs(dx), Math.abs(dy)); v = [d.from[0] + Math.sign(dx) * n, d.from[1] + Math.sign(dy) * n]; }
      }
      d.b = this.toPage(i, v); d.now = v;
      return this.paint(i);
    }
    const dx = v[0] - d.from[0], dy = v[1] - d.from[1];
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    d.moved = true;
    let [x0, y0, x1, y1] = d.orig;
    const w = x1 - x0, h = y1 - y0;
    if (d.kind === "move") {
      if (this.sel.kind === "annot" && FIXED.slice(0, 4).includes(this.sel.d.type)) { d.moved = false; return; }
      x0 = clamp(x0 + dx, -w / 2, g.w - w / 2); y0 = clamp(y0 + dy, -h / 2, g.h - h / 2);
      d.rect = [x0, y0, x0 + w, y0 + h];
    } else {
      const c = d.handle;
      if (c.includes("l")) x0 = Math.min(x0 + dx, x1 - 8);
      if (c.includes("r")) x1 = Math.max(x1 + dx, x0 + 8);
      if (c.includes("t")) y0 = Math.min(y0 + dy, y1 - 8);
      if (c.includes("b")) y1 = Math.max(y1 + dy, y0 + 8);
      const keep = this.sel.kind === "image" || this.sel.d.type === "Stamp";
      if (c.length === 2 && keep !== e.shiftKey) {
        const nw = Math.max(x1 - x0, (y1 - y0) * w / h), nh = nw * h / w;
        if (c.includes("l")) x0 = x1 - nw; else x1 = x0 + nw;
        if (c.includes("t")) y0 = y1 - nh; else y1 = y0 + nh;
      }
      d.rect = [x0, y0, x1, y1];
    }
    this.paint(i);
  }
  up(e) {
    clearTimeout(this.press_);
    if (this.pinch) return;
    if (this.holding) { this.holding = false; this.drag = null; this.paint(); return this.on.menu(e.clientX, e.clientY + 14, null); }
    if (this.tap) {
      const t = this.tap, was = this.tapped;
      this.tap = null; this.tapped = { t: t.timeStamp, x: t.clientX, y: t.clientY };
      if (this.typing()) { this.commit(); return; }
      this.press(t);
      if (was && t.timeStamp - was.t < 380 && Math.hypot(t.clientX - was.x, t.clientY - was.y) < 26) { this.drag = null; this.tapped = null; this.double_(t); if (this.textSel && !MARK.includes(this.tool)) this.on.menu(t.clientX, t.clientY + 14, null); return; }
    }
    const d = this.drag, st = this.style;
    this.drag = null;
    if (!d) return;
    if (d.kind === "draw") this.drawn(d);
    else if (d.kind === "ink") {
      let s = this.strokes[0];
      if (s.length === 1) s = [s[0], [s[0][0] + .4, s[0][1] + .4]];
      this.do("add_annot", { i: d.page, kind: "drawing", geom: [smooth(s)], author: this.on.author(), color: st.color, width: st.width ?? 2, opacity: st.opacity ?? 1 }).then(() => { this.strokes = []; this.paint(); });
    } else if (d.kind === "erase") this.do("erase", { i: d.page, points: d.pts, radius: st.width ?? 8 });
    else if (d.kind === "text" && this.textSel && MARK.includes(this.tool)) this.markSelection();
    else if (d.kind === "field") this.fill(d.field);
    else if (d.kind === "link") this.on.placed("follow", d.link.page, d.link);
    else if (d.kind === "move" || d.kind === "size") this.moved(d, e);
    this.cursor(); this.paint();
  }
  drawn(d) {
    const { page: i, a, b, from } = d, t = this.tool, now = d.now ?? from, r = box(a, b), s = this.scale;
    const tap = Math.abs(now[0] - from[0]) + Math.abs(now[1] - from[1]) < 5;
    const st = Object.fromEntries(Object.entries(this.style).filter(([k]) => ["color", "fill", "width", "opacity", "dashed"].includes(k)));
    if (t === "text box" || t === "add text") this.newText(i, tap ? [from[0], from[1] - 8 * s, from[0], from[1] - 8 * s] : this.view(i, r), t);
    else if (tap && !["f_checkbox", "f_radio"].includes(t)) return;
    else if (t === "rectangle" || t === "ellipse") this.do("add_annot", { i, kind: t, geom: r, author: this.on.author(), ...st });
    else if (LINES.includes(t)) this.do("add_annot", { i, kind: t, geom: [a, b], text: t === "measure" ? distance(a, b) : "", author: this.on.author(), ...st });
    else if (t === "redact") this.do("mark_redactions", { marks: [[i, r]] });
    else this.on.placed(t, i, tap ? this.rectPage(i, [from[0] - 7 * s, from[1] - 7 * s, from[0] + 7 * s, from[1] + 7 * s]) : r);
  }
  async moved(d, e) {
    const { kind, d: o } = this.sel, i = d.page;
    if (!d.moved) { if (kind === "para" && d.kind === "move") this.editParagraph(o, e); return; }
    const r = this.rectPage(i, d.rect), was = o.rect;
    o.goal = r;
    if (kind === "annot") await this.do("move_annot", { i, xref: o.xref, new: r });
    else if (kind === "field") await this.do("change_field", { i, xref: o.xref, rect: r });
    else if (kind === "image") await this.do("change_image", { i, k: o.k, rect: r });
    else if (d.kind === "size") await this.do("edit_paragraph", { i, k: o.k, width: Math.max(20, r[2] - r[0]), label: "Change text width" });
    else await this.do("edit_paragraph", { i, k: o.k, offset: [r[0] - was[0], r[1] - was[1]], width: o.rows > 1 ? o.width : null, label: "Move text" });
  }
  async markSelection() {
    const [a, b] = this.range(), st = this.style, kind = this.tool, todo = [];
    for (let i = a; i <= b; i++) { const q = this.lines(i).map((r) => [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]); if (q.length) todo.push([i, q]); }
    this.textSel = null;
    if (todo.length) await this.do("mark", { items: todo, kind, author: this.on.author(), color: st.color, opacity: st.opacity ?? 1 });
  }
  double_(e) {
    if (this.typing()) return;
    if (this.tool === "polygon") return this.endPolygon();
    if (this.sel?.kind === "annot") return this.sel.d.type === "FreeText" ? this.editBox(this.sel.d) : this.on.placed("annot text", this.sel.d.page, this.sel.d);
    this.selectWord(this.at(e));
  }
  selectWord(p) {
    const i = this.pageAt(p);
    if (i < 0 || !TEXTISH.includes(this.tool)) return;
    const k = this.charAt(i, this.local(i, p), false), cs = this.list(i);
    if (k === null) return;
    let a = k, b = k;
    while (a > 0 && cs[a - 1][0].trim() && cs[a - 1][5] === cs[k][5]) a--;
    while (b < cs.length - 1 && cs[b + 1][0].trim() && cs[b + 1][5] === cs[k][5]) b++;
    this.textSel = [[i, a], [i, b]];
    if (MARK.includes(this.tool)) this.markSelection();
    this.paint();
  }
  endPolygon() {
    const s = this.strokes[0], i = this.strokePage;
    this.strokes = [];
    if (this.tool !== "polygon" || !s) return;
    const p = s.filter((q, n) => !n || Math.hypot(q[0] - s[n - 1][0], q[1] - s[n - 1][1]) >= 2), { color, fill, width, opacity, dashed } = this.style;
    if (p.length > 2) this.do("add_annot", { i, kind: "polygon", geom: p, author: this.on.author(), color, fill, width, opacity, dashed });
    this.paint();
  }
  context(e) {
    if (this.editor?.div.contains(e.target) || this.field?.node.contains(e.target)) return;
    e.preventDefault();
    if (this.touch && e.button !== 2) return;          // hold() has seen to it
    const p = this.at(e), i = this.pageAt(p), o = i >= 0 ? this.objectAt(i, this.local(i, p)) : null;
    if (o && o.kind !== "link") this.select(o);
    this.on.menu(e.clientX, e.clientY, o);
  }
  wheel(e) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const r = this.root.getBoundingClientRect();
      this.fit = null;
      this.setZoom(this.zoom * Math.exp(-clamp(e.deltaY, -60, 60) * .008), { x: e.clientX - r.left, y: e.clientY - r.top });
    } else if (this.tool === "place" && e.shiftKey) {
      e.preventDefault();
      this.style.width_pt = clamp((this.style.width_pt ?? 150) * Math.exp(-(e.deltaY || e.deltaX) * .001), 8, 600);
      this.paint();
    }
  }
  key(e) {
    if (this.typing() || (e.target !== this.root && e.target !== document.body) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, r = this.root;
    if (k === "Escape") {
      this.strokes = []; this.drag = null; this.textSel = null;
      if (this.sel) this.select(null); else if (!["select", "edit"].includes(this.tool)) this.on.placed("escape", 0);
      this.paint();
    } else if (k === "Enter") { if (this.tool === "polygon") this.endPolygon(); else if (this.sel?.kind === "para") this.editParagraph(this.sel.d); else return; }
    else if ((k === "Delete" || k === "Backspace") && this.sel) this.deleteSelected();
    else if (this.sel && k.startsWith("Arrow")) {
      const n = (e.shiftKey ? 10 : 1) * this.scale, [x, y] = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[k], v = this.view(this.sel.d.page, this.sel.d.rect);
      this.moved({ kind: "move", moved: true, page: this.sel.d.page, rect: [v[0] + x, v[1] + y, v[2] + x, v[3] + y] });
    } else if (k === "PageDown" || (k === " " && !e.shiftKey)) r.scrollTop += r.clientHeight - 60;
    else if (k === "PageUp" || k === " ") r.scrollTop -= r.clientHeight - 60;
    else if (k === "Home") this.go(0);
    else if (k === "End") this.go(this.geo.length - 1);
    else if (k === "ArrowDown") r.scrollTop += 60;
    else if (k === "ArrowUp") r.scrollTop -= 60;
    else if (k === "ArrowRight") this.go(this.cur + 1);
    else if (k === "ArrowLeft") this.go(this.cur - 1);
    else return;
    e.preventDefault();
  }
  async deleteSelected() {
    if (!this.sel) return;
    const { kind, d } = this.sel;
    this.select(null);
    if (kind === "annot") await this.do("delete_annots", { items: [[d.page, d.xref]] });
    else if (kind === "field") await this.do("delete_field", { i: d.page, xref: d.xref });
    else if (kind === "image") await this.do("change_image", { i: d.page, k: d.k, remove: true });
    else if (kind === "para") await this.do("edit_paragraph", { i: d.page, k: d.k, runs: [], label: "Delete text" });
  }

  // ------------------------------------------------------------ filling in a form
  fill(f) {
    const v = this.view(f.page, f.rect), set = (value) => this.do("set_field", { i: f.page, xref: f.xref, value });
    if (f.readonly) return toast.say("This field cannot be changed.");
    if (f.kind === "Signature") return this.on.placed("sign field", f.page, f);
    if (f.kind === "CheckBox") return set(["Off", false, null, ""].includes(f.value));
    if (f.kind === "RadioButton") return set(true);
    const g = this.live.get(f.page).div.getBoundingClientRect();
    if (f.options.length) return menu(f.options.map((o) => ({ title: String(o), icon: o === f.value ? "check" : null, fn: () => set(o) })), g.left + v[0], g.top + v[3] + 2, this.root);
    if (f.kind !== "Text") return;
    if (this.touch) { const z = this.zoom; this.enlarge(f.size || clamp((f.rect[3] - f.rect[1]) * .62, 7, 12), this.spot(f.page, v)); if (z !== this.zoom) return this.fill(f); }
    const n = el(f.multiline ? "textarea.fill" : "input.fill", { "aria-label": f.label || f.name, maxLength: f.maxlen || 524288 });
    n.value = f.value ?? "";
    const size = (f.size || clamp((f.rect[3] - f.rect[1]) * (f.multiline ? .3 : .62), 7, 12)) * this.scale;
    Object.assign(n.style, { left: v[0] + "px", top: v[1] + "px", width: v[2] - v[0] + "px", height: v[3] - v[1] + "px", fontSize: size + "px" });
    this.field = { node: n, take: () => (n.value !== (f.value ?? "") ? set(n.value) : null) };
    n.onkeydown = async (e) => {
      if (e.key === "Escape") { this.field = null; n.remove(); this.root.focus(); }
      else if (e.key === "Enter" && !f.multiline) { await this.commit(); this.root.focus(); }
      else if (e.key === "Tab") { e.preventDefault(); await this.commit(); this.nextField(f, e.shiftKey ? -1 : 1); }
      else return;
      e.stopPropagation();
    };
    this.live.get(f.page).div.append(n);
    n.focus({ preventScroll: this.touch }); n.select();
    this.on.editing(); this.reveal();
  }
  async nextField(f, step) {
    for (let i = f.page, first = true; i >= 0 && i < this.pages.length; i += step, first = false) {
      const d = this.read(i);
      await d.load;
      let l = this.data.get(i).fields.filter((q) => !q.readonly && q.kind === "Text");
      if (step < 0) l = l.reverse();
      const n = first ? l[l.findIndex((q) => q.xref === f.xref) + 1] : l[0];
      if (n) { const v = this.view(i, n.rect); this.go(i, v[1] / this.scale); await Promise.resolve(); return this.fill(n); }
    }
  }

  // ------------------------------------------------------------ typing on the page
  async face(i, name) {
    if (!name || this.faces.has(name)) return;
    this.faces.set(name, null);
    const data = await this.do("font_file", { i, name });
    if (!data) return;
    try { const f = new FontFace("pdf " + name.replace(/[^\w-]/g, " "), data); await f.load(); document.fonts.add(f); this.faces.set(name, f); } catch { /* cut down too far for the browser */ }
  }
  css(r) {
    const own = !r.family && this.faces.get(r.font) && r.bold === r.bold0 && r.italic === r.italic0;
    return { fontFamily: `${own ? `"pdf ${r.font.replace(/[^\w-]/g, " ")}", ` : ""}"${r.family ?? r.like ?? "Liberation Sans"}", "Noto Sans Devanagari", sans-serif`, fontSize: r.size * this.scale + "px", color: r.color,
      fontWeight: r.bold && !own ? 700 : 400, fontStyle: r.italic && !own ? "italic" : "normal", textDecoration: r.underline ? "underline" : "none" };
  }
  async editParagraph(p, e) {
    this.opening = true;
    try { await this.editParagraph_(p, e); } finally { this.opening = false; }
  }
  async editParagraph_(p, e) {
    await this.commit();
    const hit = e && this.toPage(p.page, this.local(p.page, this.at(e)));
    this.enlarge(Math.min(...p.runs.map((r) => r.size)), e ? [e.clientX, e.clientY] : this.spot(p.page, this.view(p.page, p.rect)));
    await Promise.all([...new Set(p.runs.map((r) => r.font))].map((f) => this.face(p.page, f)));
    const v = this.view(p.page, p.rect);
    await this.open({ kind: "para", p, page: p.page, v, wrap: p.rows > 1, align: p.align, rows: p.rows, lead: p.rows > 1 ? p.pitch * this.scale : v[3] - v[1],
      runs: p.runs.map((r) => ({ ...r, bold0: r.bold, italic0: r.italic })) });
    const ed = this.editor;
    ed.before = JSON.stringify(this.takeRuns());
    let range;
    if (e) {          // the same spot on the page, wherever the zoom has put it
      const r = this.root.getBoundingClientRect(), g = this.geo[p.page], q = this.pt(p.page, hit);
      e = { clientX: r.left - this.root.scrollLeft + g.x + q[0], clientY: r.top - this.root.scrollTop + g.y + q[1] };
    }
    if (e) range = document.caretRangeFromPoint?.(e.clientX, e.clientY) ?? (() => { const c = document.caretPositionFromPoint?.(e.clientX, e.clientY); if (!c) return null; const r = document.createRange(); r.setStart(c.offsetNode, c.offset); return r; })();
    if (!range || !ed.div.contains(range.startContainer)) { range = document.createRange(); range.selectNodeContents(ed.div); range.collapse(false); }
    getSelection().removeAllRanges(); getSelection().addRange(range);
    if (this.touch) this.reveal();
  }
  newText(i, v, kind) {
    const old = this.scale;
    this.enlarge(this.style.size ?? 12, this.spot(i, v));
    v = v.map((x) => x * this.scale / old);
    const st = this.style, size = st.size ?? 12, wrap = v[2] - v[0] > 20, s = this.scale;
    if (!wrap) v = [v[0], v[1], v[0] + 30, v[1] + size * s * 1.35];
    this.open({ kind, page: i, v, wrap, align: st.align ?? "left", lead: size * s * 1.25,
      runs: [{ n: 0, text: "", size, color: st.color ?? "#14231d", family: kind === "add text" ? st.family ?? "Carlito" : null, like: "Liberation Sans", bold: !!st.bold, italic: !!st.italic, underline: !!st.underlined }] });
  }
  editBox(a) {
    this.select(null);
    this.enlarge(a.size, this.spot(a.page, this.view(a.page, a.rect)));
    this.open({ kind: "change box", a, page: a.page, v: this.view(a.page, a.rect), wrap: true, align: "left", lead: a.size * this.scale * 1.25, runs: [{ n: 0, text: a.text, size: a.size, color: a.color ?? "#000000", like: "Liberation Sans" }] });
  }
  async open(ed) {
    // the box is measured to the letter, so its fonts must be there first
    const want = ed.runs.map((r) => { const c = this.css(r); return document.fonts.load(`${c.fontStyle} ${c.fontWeight} 16px ${c.fontFamily.replace(/, sans-serif$/, "")}`, r.text || "a"); });
    if (ed.rows) await Promise.race([Promise.all(want).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))]);
    if (this.dead) return;
    const l = this.live.get(ed.page), w = ed.v[2] - ed.v[0], h = ed.v[3] - ed.v[1];
    let paper = this.night ? "#171f1c" : "#ffffff";
    if (l && !l.part && !this.night) {
      const k = l.pic.width / this.geo[ed.page].w, x = clamp(Math.round((ed.v[0] - 4) * k), 0, l.pic.width - 1), y = clamp(Math.round((ed.v[1] - 2) * k), 0, l.pic.height - 1);
      const c = l.pic.getContext("2d", { willReadFrequently: false }).getImageData(x, y, 1, 1).data;
      paper = `rgb(${c[0]},${c[1]},${c[2]})`;
    }
    const div = ed.div = el("div.editor", { role: "textbox", "aria-multiline": "true", "aria-label": "Text on the page", spellcheck: "true" });
    div.contentEditable = "plaintext-only";
    if (div.contentEditable !== "plaintext-only") div.contentEditable = "true";
    const top = ed.kind === "para" && ed.rows > 1 ? (ed.lead - (h - (ed.rows - 1) * ed.lead)) / 2 : 0;
    Object.assign(div.style, { left: ed.v[0] - 5 + "px", top: ed.v[1] - 4 - top + "px", background: paper, lineHeight: ed.lead + "px", textAlign: ed.align, minHeight: h + "px" });
    if (ed.wrap) div.style.width = w + 10 + "px";
    else Object.assign(div.style, { minWidth: w + 12 + "px", whiteSpace: "pre", maxWidth: this.geo[ed.page].w - ed.v[0] + 8 + "px" });
    this.editor = ed;
    this.showRuns(ed.runs);
    div.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { this.commit(false); this.root.focus(); }
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { this.commit(); this.root.focus(); }
      else if ((e.ctrlKey || e.metaKey) && "biu".includes(e.key.toLowerCase()) && ed.kind !== "text box" && ed.kind !== "change box") { const k = { b: "bold", i: "italic", u: "underline" }[e.key.toLowerCase()]; this.format(k, !this.here()[k]); }
      else { e.stopPropagation(); return; }
      e.preventDefault(); e.stopPropagation();
    });
    div.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
    (l?.div ?? this.sheets).append(div);
    if (ed.wrap && ed.rows) {        // screen letters can be a touch wider than printed ones: make room for the same line breaks
      for (let k = 0; k < w * .05 + 2 && Math.round(div.scrollHeight / ed.lead) > ed.rows; k += 2) div.style.width = w + 10 + k + "px";
    }
    div.focus({ preventScroll: true });
    this.select(null);
    this.on.editing();
    if (this.touch) this.reveal();
  }
  showRuns(runs) {
    this.editor.runs = runs;
    this.editor.div.replaceChildren(...runs.map((r, n) => { const s = el("span", {}, r.text); s.dataset.r = n; Object.assign(s.style, this.css(r)); return s; }));
    if (!runs.some((r) => r.text)) Object.assign(this.editor.div.style, this.css(runs[0]));
  }
  /** Reads back what was typed, run by run. */
  takeRuns() {
    const { div, runs } = this.editor, out = [];
    const walk = (n, r) => {
      if (n.nodeType === 3) { if (n.data) { if (out.at(-1)?.src === r) out.at(-1).text += n.data; else out.push({ ...r, src: r, text: n.data }); } return; }
      if (n.nodeName === "BR" && n !== div.lastChild) return walk(document.createTextNode("\n"), r);
      if (n.nodeName === "DIV" && n !== div && out.length) walk(document.createTextNode("\n"), r);
      const own = n.dataset?.r !== undefined ? runs[+n.dataset.r] : r;
      n.childNodes.forEach((c) => walk(c, own));
    };
    walk(div, runs[0]);
    return out.map(({ src, ...r }) => r);
  }
  offsets() {
    const s = getSelection(), { div } = this.editor;
    if (!s.rangeCount || !div.contains(s.anchorNode)) return null;
    const g = s.getRangeAt(0), a = document.createRange();
    a.selectNodeContents(div); a.setEnd(g.startContainer, g.startOffset);
    const from = a.toString().length;
    return [from, from + g.toString().length];
  }
  here() {
    const s = this.offsets(), runs = this.takeRuns();
    let n = 0;
    for (const r of runs) { n += r.text.length; if (n >= (s?.[1] ?? 0)) return r; }
    return this.editor.runs[0];
  }
  format(key, value) {
    const ed = this.editor;
    if (key === "align") { ed.align = value; ed.div.style.textAlign = value; return this.on.editing(); }
    const o = this.offsets(), all = !o || o[0] === o[1], out = [];
    let n = 0;
    for (const r of this.takeRuns().length ? this.takeRuns() : [ed.runs[0]]) {
      const a = n, b = n + r.text.length, x = all ? a : clamp(o[0], a, b), y = all ? b : clamp(o[1], a, b);
      n = b;
      if (x >= y && !(all && !r.text)) { out.push(r); continue; }
      if (x > a) out.push({ ...r, text: r.text.slice(0, x - a) });
      out.push({ ...r, text: r.text.slice(x - a, y - a), [key]: value });
      if (y < b) out.push({ ...r, text: r.text.slice(y - a) });
    }
    this.showRuns(out);
    if (key === "size" && all && ed.kind !== "para") { ed.lead = value * this.scale * 1.25; ed.div.style.lineHeight = ed.lead + "px"; }
    ed.div.focus({ preventScroll: true });
    if (o) this.restore(o);
    this.on.editing();
  }
  restore([a, b]) {
    const r = document.createRange(), w = document.createTreeWalker(this.editor.div, NodeFilter.SHOW_TEXT);
    let n = 0, t, began = false;
    r.selectNodeContents(this.editor.div); r.collapse(false);
    while ((t = w.nextNode())) {
      if (!began && n + t.length >= a) { r.setStart(t, a - n); began = true; }
      if (n + t.length >= b) { r.setEnd(t, b - n); break; }
      n += t.length;
    }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
  /** Closes whatever is being typed; keep = false throws it away. */
  async commit(keep = true) {
    if (this.field) { const f = this.field; this.field = null; if (keep) await f.take(); f.node.remove(); this.on.editing(); }
    const ed = this.editor;
    if (!ed) return;
    let runs = this.takeRuns();
    const s = this.scale, w = ed.div.offsetWidth - 10, h = ed.div.offsetHeight;
    this.editor = null;
    while (runs.length && runs.at(-1).text.endsWith("\n")) { runs.at(-1).text = runs.at(-1).text.slice(0, -1); if (!runs.at(-1).text) runs.pop(); }
    const text = runs.map((r) => r.text).join(""), i = ed.page, send = runs.map(({ n, text: t, size, color, family, bold, italic, underline }) => ({ n, text: t, size, color, family, bold, italic, underline }));
    if (keep) {
      if (ed.kind === "para") {
        const turned = ed.align !== ed.p.align;
        if (JSON.stringify(runs) !== ed.before || turned) await this.do("edit_paragraph", { i, k: ed.p.k, runs: send, align: ed.align, width: turned && ed.p.rows === 1 ? ed.p.width : null });
      } else if (ed.kind === "change box") { if (text !== ed.a.text) await this.do("style_annot", { i, xref: ed.a.xref, text }); }
      else if (text.trim()) {
        if (ed.kind === "add text") await this.do("add_text", { i, point: this.toPage(i, [ed.v[0], ed.v[1]]), runs: send, width: ed.wrap ? w / s : 0, align: ed.align });
        else await this.do("add_annot", { i, kind: "text box", geom: this.rectPage(i, [ed.v[0], ed.v[1], ed.v[0] + (ed.wrap ? Math.max(w, ed.v[2] - ed.v[0]) : w + 6 * s), ed.v[1] + Math.max(ed.wrap ? ed.v[3] - ed.v[1] : 0, h)]), text, author: this.on.author(), color: runs[0].color, fill: this.style.fill, width: this.style.width ?? 0, opacity: this.style.opacity ?? 1, size: runs[0].size });
      }
    }
    if (ed.kind === "para" || ed.kind === "add text") { clearTimeout(this.soon); await this.draw(); }
    ed.div.remove();
    this.on.editing(); this.paint();
  }
}
