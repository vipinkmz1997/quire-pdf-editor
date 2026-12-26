// The side panel, the page organiser and the start screen.
import { $, button, closeMenu, el, form, human, icon, iconButton, menu, pick, plural, readFile, download, toast } from "./ui.js";
import { call } from "./engine.js";
import * as store from "./store.js";

export const NAMES = { Highlight: "Highlight", Underline: "Underline", StrikeOut: "Strikethrough", Squiggly: "Squiggly line", Text: "Note", FreeText: "Text box", Square: "Rectangle", Circle: "Ellipse", Line: "Line", Ink: "Drawing",
  Polygon: "Polygon", PolyLine: "Polyline", Stamp: "Stamp", Redact: "Marked for redaction", FileAttachment: "Attached file", Caret: "Insertion" };

/** Small pictures of the pages: to go to, choose, drag into order and drop files between. */
export class PageList {
  constructor(view, px, grid) {
    Object.assign(this, { view, px, grid, chosen: new Set(), last: 0, items: [], todo: new Set() });
    this.root = el("div." + (grid ? "grid" : "thumbs"), { role: "listbox", "aria-multiselectable": "true", "aria-label": "Pages" });
    this.eye = new IntersectionObserver((es) => { for (const e of es) { e.target.seen = e.isIntersecting; if (e.isIntersecting && e.target.stale) this.todo.add(e.target); else this.todo.delete(e.target); } this.work(); }, { root: this.root, rootMargin: "300px" });
    this.root.addEventListener("keydown", (e) => this.key(e));
    this.root.addEventListener("dragover", (e) => { if (e.dataTransfer.types.some((t) => t === "text/quire-pages" || t === "Files")) { e.preventDefault(); e.stopPropagation(); this.showSlot(e); } });
    this.root.addEventListener("dragleave", (e) => { if (!this.root.contains(e.relatedTarget)) this.slot(null); });
    this.root.addEventListener("drop", (e) => this.drop(e));
    this.root.addEventListener("contextmenu", (e) => {
      const it = e.target.closest(".thumb");
      e.preventDefault();
      if (it && !this.chosen.has(it.n)) this.pick([it.n]);
      view.win.pagesMenu(this, e.clientX, e.clientY);
    });
    this.apply(null);
  }
  apply(changed) {
    const s = this.view.canvas.pages;
    while (this.items.length > s.length) { const it = this.items.pop(); this.eye.unobserve(it); it.remove(); }
    while (this.items.length < s.length) {
      const n = this.items.length, pic = el("canvas"), it = el("div.thumb", { role: "option", tabIndex: -1, draggable: true, "aria-label": `Page ${n + 1}` }, el("div.sheet", {}, pic), el("span", {}, String(n + 1)));
      it.n = n; it.pic = pic; it.stale = true;
      it.onclick = (e) => this.click(n, e);
      it.ondblclick = () => this.grid && this.view.win.leavePages(n);
      it.ondragstart = (e) => { if (!this.chosen.has(n)) this.pick([n]); e.dataTransfer.setData("text/quire-pages", JSON.stringify(this.pages())); e.dataTransfer.effectAllowed = "move"; };
      this.items.push(it); this.root.append(it); this.eye.observe(it);
    }
    for (const i of changed ?? s.keys()) {
      const it = this.items[i];
      if (!it) continue;
      const k = this.px / Math.max(s[i][0], s[i][1] * (this.grid ? 1 : .75));
      it.k = k; it.stale = true;
      Object.assign(it.pic.parentNode.style, { width: s[i][0] * k + "px", height: s[i][1] * k + "px" });
      if (it.seen) this.todo.add(it);
    }
    if (changed === null) this.pick([...this.chosen].filter((i) => i < s.length));
    this.work();
  }
  async work() {
    if (this.busy) return;
    this.busy = true;
    while (this.todo.size) {
      const it = this.todo.values().next().value;
      this.todo.delete(it);
      if (!it.isConnected || !it.stale) continue;
      it.stale = false;
      try {
        const r = await call("render", { doc: this.view.id, i: it.n, s: it.k * Math.min(2, devicePixelRatio || 1) }, true), px = new Uint8ClampedArray(r.w * r.h * 4);
        for (let a = 0, b = 0; a < px.length; a += 4, b += 3) { px[a] = r.blob[b]; px[a + 1] = r.blob[b + 1]; px[a + 2] = r.blob[b + 2]; px[a + 3] = 255; }
        it.pic.width = r.w; it.pic.height = r.h;
        it.pic.getContext("2d").putImageData(new ImageData(px, r.w, r.h), 0, 0);
      } catch { /* the page went away, or its own error already shows on the desk */ }
    }
    this.busy = false;
  }
  current(i) {
    this.items.forEach((it) => it.classList.toggle("now", it.n === i));
    const it = this.items[i], r = this.root;
    if (it && !this.grid && r.clientHeight && (it.offsetTop < r.scrollTop || it.offsetTop + it.offsetHeight > r.scrollTop + r.clientHeight)) r.scrollTop = it.offsetTop - r.clientHeight * .3;
  }
  pages() { return [...this.chosen].sort((a, b) => a - b); }
  pick(list) { this.chosen = new Set(list); this.items.forEach((it) => { const on = this.chosen.has(it.n); it.classList.toggle("on", on); it.setAttribute("aria-selected", on); }); }
  click(n, e) {
    if (e.shiftKey) { const a = Math.min(this.last, n), b = Math.max(this.last, n); this.pick(Array.from({ length: b - a + 1 }, (_, k) => a + k)); }
    else if (e.ctrlKey || e.metaKey || (this.grid && this.coarse?.matches)) { const c = new Set(this.auto === [...this.chosen].join() ? [] : this.chosen); this.auto = null; if (c.has(n)) c.delete(n); else c.add(n); this.pick(c); this.last = n; }
    else { this.pick([n]); this.last = n; if (!this.grid) { this.view.win.closeDrawer(); this.view.canvas.go(n); } }
    this.items[n]?.focus({ preventScroll: true });
  }
  coarse = matchMedia("(pointer: coarse)");
  key(e) {
    const step = this.grid ? Math.max(1, Math.floor((this.root.clientWidth - 20) / (this.items[0]?.offsetWidth + 22 || 1))) : 1, d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: step, ArrowUp: -step }[e.key];
    if (d) { const n = Math.min(this.items.length - 1, Math.max(0, (e.target.n ?? this.last) + d)); if (e.shiftKey) { const c = new Set(this.chosen); c.add(n); this.pick(c); } else this.pick([n]); this.last = n; this.items[n].focus(); if (!this.grid) this.view.canvas.go(n); }
    else if (e.key === "Enter") this.grid ? this.view.win.leavePages(e.target.n ?? this.last) : this.view.canvas.go(e.target.n ?? this.last);
    else if (e.key === "Delete" && this.chosen.size) this.view.win.withPages(this, "delete_pages");
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") this.pick(this.items.keys());
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  showSlot(e) {
    let best = 0, dist = Infinity, after = false;
    for (const it of this.items) {
      const r = it.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, d = Math.hypot((e.clientX - x) * (this.grid ? 1 : .01), (e.clientY - y) * (this.grid ? 2 : 1));
      if (d < dist) { dist = d; best = it.n; after = this.grid ? e.clientX > x : e.clientY > y; }
    }
    this.slot(best + (after ? 1 : 0));
    const r = this.root.getBoundingClientRect();
    if (e.clientY > r.bottom - 40) this.root.scrollTop += 14; else if (e.clientY < r.top + 40) this.root.scrollTop -= 14;
  }
  slot(at) {
    this.at = at;
    this.items.forEach((it) => { it.classList.toggle("before", it.n === at); it.classList.toggle("after", at === this.items.length && it.n === at - 1); });
  }
  async drop(e) {
    const at = this.at ?? this.items.length, t = e.dataTransfer.getData("text/quire-pages"), files = [...e.dataTransfer.files];
    if (!t && !files.length) return;
    e.preventDefault(); e.stopPropagation(); this.slot(null); document.body.classList.remove("dropping");
    if (t) this.move(JSON.parse(t), at);
    else this.view.win.guard(async () => call("insert_files", { doc: this.view.id, at, files: await Promise.all(files.map(async (f) => { const r = await readFile(f); return [r.name, r.data]; })) }));
  }
  async move(pages, at) { await this.view.win.guard(async () => { const n = await call("move_pages", { doc: this.view.id, pages, before: at }); this.pick(n ?? []); }); }
}

export class SidePanel {
  constructor(view) {
    this.view = view;
    this.tabs = {}; this.bodies = {};
    const row = el("div.sidetabs", { role: "tablist" });
    this.thumbs = new PageList(view, 168, false);
    this.root = el("aside.side", { "aria-label": "Side panel" }, row);
    const parts = { pages: ["pages", "Pages", this.thumbs.root], marks: ["bookmark", "Bookmarks", this.marks()], search: ["search", "Search", this.search()], comments: ["comment", "Comments", this.comments()], files: ["attach", "Attachments", this.files()] };
    for (const [k, [ic, tip, body]] of Object.entries(parts)) {
      this.tabs[k] = iconButton(ic, tip, () => this.show(k)); this.tabs[k].setAttribute("role", "tab");
      row.append(this.tabs[k]); this.bodies[k] = body; body.classList.add("sidebody"); this.root.append(body);
    }
    const grip = el("div.grip", { title: "Drag to resize" });
    grip.onpointerdown = (e) => { grip.setPointerCapture(e.pointerId); grip.onpointermove = (m) => { this.root.style.width = Math.min(520, Math.max(190, m.clientX - this.root.getBoundingClientRect().left)) + "px"; }; grip.onpointerup = () => { grip.onpointermove = null; }; };
    this.root.append(grip);
    this.show("pages");
  }
  show(k) {
    this.current = k;
    for (const [n, b] of Object.entries(this.tabs)) { b.classList.toggle("on", n === k); b.setAttribute("aria-selected", n === k); this.bodies[n].hidden = n !== k; }
    this.reload();
    if (k === "search") { this.query.focus(); this.query.select(); }
  }
  apply(changed) { this.thumbs.apply(changed); clearTimeout(this.soon); this.soon = setTimeout(() => this.reload(), 250); }
  reload() { ({ marks: () => this.loadMarks(), comments: () => this.loadComments(), files: () => this.loadFiles() })[this.current]?.(); }
  ask(name, args = {}) { return this.view.canvas.do(name, args); }

  // bookmarks
  marks() {
    this.markList = el("div.list.tree");
    return el("div", {}, button([icon("plus"), "Add bookmark here"], () => this.addMark(), ".plain"), this.markList);
  }
  async loadMarks() {
    const toc = (this.toc = await this.ask("toc")) ?? [];
    this.markList.replaceChildren(...toc.map(([lvl, title, page], n) => el("div.item", { style: { paddingLeft: 10 + (lvl - 1) * 16 + "px" }, tabIndex: 0, role: "button", title: `${title}, page ${page}`,
      onclick: () => { this.view.win.closeDrawer(); this.view.canvas.go(Math.max(0, page - 1)); }, onkeydown: (e) => e.key === "Enter" && this.view.canvas.go(Math.max(0, page - 1)),
      oncontextmenu: (e) => { e.preventDefault(); this.markMenu(n, e.clientX, e.clientY); } }, el("span", {}, title), iconButton("more", "Bookmark options", (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); this.markMenu(n, r.left, r.bottom); }))));
    if (!toc.length) this.markList.append(el("p.none", {}, "No bookmarks yet. Go to a page and add one to jump back to it later."));
  }
  async addMark() {
    const c = this.view.canvas, i = c.cur, r = await form("Add bookmark", [["n", "Name", "text", c.selectedText().split(/\s+/).join(" ").slice(0, 80) || `Page ${i + 1}`]], { ok: "Add bookmark", intro: `Opens page ${i + 1}.` });
    if (!r?.n.trim()) return;
    const toc = (await this.ask("toc")) ?? [];
    let at = toc.findIndex((t) => t[2] > i + 1); if (at < 0) at = toc.length;
    toc.splice(at, 0, [at === 0 ? 1 : Math.min(toc[at - 1][0], toc[at]?.[0] ?? 1), r.n.trim(), i + 1]);
    await this.ask("set_toc", { toc }); this.loadMarks();
  }
  markMenu(n, x, y) {
    const toc = this.toc.map((t) => [...t]), save = async (t) => { await this.ask("set_toc", { toc: t }); this.loadMarks(); };
    menu([
      { title: "Rename…", icon: "edit", fn: async () => { const r = await form("Rename bookmark", [["n", "Name", "text", toc[n][1]]], { ok: "Rename" }); if (r?.n.trim()) { toc[n][1] = r.n.trim(); save(toc); } } },
      { title: "Point to the current page", fn: () => { toc[n][2] = this.view.canvas.cur + 1; save(toc); } },
      { title: "Move under the one above", off: !n, fn: () => { toc[n][0]++; save(toc); } },
      { title: "Move out one level", off: toc[n][0] < 2, fn: () => { toc[n][0]--; save(toc); } }, null,
      { title: "Delete", icon: "delete", fn: () => { let k = n + 1; while (k < toc.length && toc[k][0] > toc[n][0]) k++; save([...toc.slice(0, n), ...toc.slice(k)]); } },
    ], x, y);
  }

  // search
  search() {
    this.query = el("input", { type: "search", placeholder: "Find in this PDF", "aria-label": "Find in this PDF" });
    this.with = el("input", { type: "text", placeholder: "Replace with", "aria-label": "Replace with" });
    this.caseBox = el("input", { type: "checkbox" });
    this.rep = el("div.replace", { hidden: true }, this.with, el("div", {}, el("label.check", {}, this.caseBox, "Match case"), button("Replace all", () => this.replace())));
    this.count = el("span.count", { role: "status" });
    this.results = el("div.list");
    this.query.oninput = () => { clearTimeout(this.wait); this.wait = setTimeout(() => this.find(), 280); };
    this.query.onkeydown = (e) => { if (e.key === "Enter") { this.view.canvas.hits.length ? this.step(e.shiftKey ? -1 : 1) : this.find(); e.preventDefault(); } };
    return el("div", {}, this.query, this.rep, el("div.steps", {}, this.count, iconButton("up", "Previous match", () => this.step(-1)), iconButton("down", "Next match", () => this.step(1))), this.results);
  }
  async find() {
    const q = this.query.value.trim(), c = this.view.canvas, me = (this.finding = {});
    this.results.replaceChildren(); c.hits = []; c.hit = -1; this.count.textContent = "";
    if (!q) return c.paint();
    let first = true;
    for (let at = 0; at !== null && c.hits.length < 2000;) {
      const r = await this.ask("search", { text: q, start: at });
      if (!r || this.finding !== me) return;
      const n = c.hits.length;
      c.hits.push(...r.hits);
      r.hits.forEach((h, k) => n + k < 400 && this.results.append(el("div.item.two", { tabIndex: 0, role: "button", onclick: () => { this.view.win.closeDrawer(); this.showHit(n + k); }, onkeydown: (e) => e.key === "Enter" && this.showHit(n + k) }, el("span", {}, h.text), el("small", {}, `Page ${h.page + 1}`))));
      at = r.next;
      this.count.textContent = `${at === null ? "" : "Searching. "}${plural(c.hits.length, "match").replace("matchs", "matches")}`;
      if (first && c.hits.some((h) => h.page >= c.cur)) { first = false; this.showHit(c.hits.findIndex((h) => h.page >= c.cur), true); }
      c.paint();
    }
    if (!c.hits.length) this.count.textContent = "No matches"; else if (first) this.showHit(0, true);
    if (c.hits.length >= 2000) this.count.textContent = "First 2000 matches";
  }
  showHit(n, quiet) {
    const c = this.view.canvas, h = c.hits[(n + c.hits.length) % c.hits.length];
    if (!h) return;
    c.hit = c.hits.indexOf(h);
    if (this.view.mode === "pages") this.view.win.setMode("read");
    const v = c.view(h.page, h.rect), g = c.geo[h.page], y = g.y + v[1];
    if (y < c.root.scrollTop + 30 || y > c.root.scrollTop + c.root.clientHeight - 90) c.go(h.page, v[1] / c.scale);
    if (!quiet) this.count.textContent = `${c.hit + 1} of ${c.hits.length}`;
    [...this.results.children].forEach((x, k) => x.classList.toggle("on", k === c.hit));
    this.results.children[c.hit]?.scrollIntoView({ block: "nearest" });
    c.paint();
  }
  step(d) { const c = this.view.canvas; if (c.hits.length) this.showHit(c.hit + d); else this.find(); }
  async replace() {
    if (!this.query.value) return;
    const n = await this.ask("replace_text", { find: this.query.value, repl: this.with.value, case: this.caseBox.checked });
    if (n === undefined) return;
    this.view.canvas.hits = []; this.results.replaceChildren(); this.view.canvas.paint();
    this.count.textContent = n ? `Replaced ${n}` : "No matches in editable text";
  }

  // comments
  comments() { this.notes = el("div.list"); return el("div", {}, this.notes); }
  async loadComments() {
    const all = (await this.ask("comments")) ?? [], win = this.view.win;
    const show = (a) => { win.closeDrawer(); if (this.view.mode === "pages") win.setMode("read"); const c = this.view.canvas; c.go(a.page, c.view(a.page, a.rect)[1] / c.scale); c.read(a.page).load.then(() => { const now = c.data.get(a.page)?.annots.find((x) => x.xref === a.xref); if (now) c.select({ kind: "annot", d: now }); }); };
    const more = (a, x, y) => menu([{ title: "Edit text…", icon: "edit", fn: () => win.annotText(this.view, a) }, { title: "Reply…", icon: "reply", fn: () => win.placed(this.view, "reply", a.page, a) }, null, { title: "Delete", icon: "delete", fn: () => this.ask("delete_annots", { items: [[a.page, a.xref]] }) }], x, y);
    const list = all.filter((a) => !a.reply).sort((a, b) => a.page - b.page || a.rect[1] - b.rect[1]);
    this.notes.replaceChildren(...list.map((a) => {
      const text = a.text.trim() || (a.marked ? `“${a.marked.split(/\s+/).join(" ").slice(0, 90)}”` : "");
      return el("div.item.note", { tabIndex: 0, role: "button", onclick: () => show(a), onkeydown: (e) => e.key === "Enter" && show(a), oncontextmenu: (e) => { e.preventDefault(); more(a, e.clientX, e.clientY); } },
        el("i.dot", { style: { background: a.type !== "Stamp" && a.color ? a.color : "var(--muted)" } }),
        el("span", {}, el("b", {}, NAMES[a.type] ?? a.type), el("small", {}, `${a.author ? a.author + ", " : ""}page ${a.page + 1}`), text ? el("p", {}, text) : null,
          ...all.filter((r) => r.reply === a.xref).map((r) => el("p.reply", {}, el("b", {}, r.author || "Reply"), " ", r.text))),
        iconButton("more", "Comment options", (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); more(a, r.left, r.bottom); }));
    }));
    if (!list.length) this.notes.append(el("p.none", {}, "No comments yet. Highlights, notes, drawings and stamps you add show up here."));
  }

  // attachments
  files() { this.fileList = el("div.list"); return el("div", {}, button([icon("plus"), "Attach a file"], async () => { const [f] = await pick(""); if (f) { await this.ask("attach", { name: f.name, data: f.data }); this.loadFiles(); } }, ".plain"), this.fileList); }
  async loadFiles() {
    const list = (await this.ask("attachments")) ?? [];
    this.fileList.replaceChildren(...list.map((f) => el("div.item.two", {}, el("span", {}, f.name), el("small", {}, human(f.size)), iconButton("save", "Save a copy", async () => { const d = await this.ask("attachment", { n: f.n }); if (d) download(f.name.split(/[\\/]/).pop(), d); }), iconButton("delete", "Remove", async () => { await this.ask("detach", { n: f.n }); this.loadFiles(); }))));
    if (!list.length) this.fileList.append(el("p.none", {}, "Files attached to this PDF travel inside it. There are none yet."));
  }
}

// ---------------------------------------------------------------- start screen
const TASKS = ["merge", "from_images", "home_compress", "home_ocr", "home_word", "home_protect", "home_sign", "compare"];
export async function home(win) {
  const recent = win.canKeep ? (await store.all("recent")).sort((a, b) => b.when - a.when).slice(0, 24) : [];
  const left = el("section.start", {}, el("h1", {}, recent.length ? "Pick up where you left off" : "Open a PDF to begin"),
    el("p", {}, "Files stay on this computer; nothing is uploaded. Pictures, Word files, e-books and text open too, as new PDFs."),
    el("div.go", {}, button("Open a file…", () => win.run("open"), ".main"), button("New blank PDF", () => win.run("new"))));
  if (recent.length) left.append(el("div.recent", {}, recent.map((r) => el("button.paper", { type: "button", title: r.name, onclick: () => win.openRecent(r), oncontextmenu: (e) => { e.preventDefault(); menu([{ title: "Open", icon: "open", fn: () => win.openRecent(r) }, { title: "Remove from this list", icon: "close", fn: async () => { await store.drop("recent", r.key); win.showHome(); } }], e.clientX, e.clientY); } },
    r.thumb ? el("img", { src: r.thumb, alt: "" }) : el("i.blank", {}, icon("lock", 28)), el("span", {}, r.name.replace(/\.pdf$/i, "")), el("small", {}, new Date(r.when).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }))))));
  else left.append(el("button.desk-empty", { type: "button", onclick: () => win.run("open"), "aria-label": "Drop a file here, or click to choose one" }, el("i"), el("i"), el("i", {}, el("span", {}, matchMedia("(pointer: coarse)").matches ? "Tap to choose a file" : "Drop a file here"))));
  return el("div.home", {}, left, el("section.tasks", {}, el("h2", {}, "Do one thing"), TASKS.map((k) => { const c = win.commands[k]; return button([icon(c.icon), c.title], () => win.run(k), ".plain"); })));
}
void $; void closeMenu; void toast;
