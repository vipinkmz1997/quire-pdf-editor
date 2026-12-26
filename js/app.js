// The window: frame, commands, and everything that joins the page view to the engine.
import { $, button, closeMenu, colour, download, el, form, human, icon, iconButton, markCanvas, menu, pick, picture, plural, readFile, settings, sheet, spell, stampCanvas, stem, textCanvas, toast, toPng } from "./ui.js";
import * as E from "./engine.js";
import { call } from "./engine.js";
import { Canvas, MARK } from "./canvas.js";
import { home, NAMES, PageList, SidePanel } from "./panels.js";
import { present, signature } from "./dialogs.js";
import * as store from "./store.js";

const VERSION = "1.0.0", SOURCE = "https://github.com/vipinkmz1997/quire-pdf-editor";       // SOURCE: the address of the public repository, shown in About
const OPENABLE = ".pdf,.png,.jpg,.jpeg,.bmp,.gif,.tif,.tiff,.webp,.svg,.docx,.pptx,.xlsx,.epub,.xps,.oxps,.cbz,.mobi,.fb2,.txt,.md,.html,.htm", PICS = ".png,.jpg,.jpeg,.bmp,.gif,.tif,.tiff,.webp";
const PAPER = [["A4", [595, 842]], ["A3", [842, 1191]], ["A5", [420, 595]], ["Letter", [612, 792]], ["Legal", [612, 1008]], ["Tabloid", [792, 1224]]];
const MM = 72 / 25.4;
const MODES = { read: "Read", edit: "Edit", comment: "Comment", pages: "Pages", forms: "Forms", protect: "Protect", convert: "Convert" };
const BARS = {
  read: "t_select t_hand | fit_width fit_page two_pages night | find present print | details read_ocr",
  edit: "t_edit t_addtext t_addimage t_link | replace crop | watermark header background | ocr",
  comment: "t_select t_highlight t_underline t_strike t_squiggly | t_note t_textbox | t_drawing t_eraser t_line t_arrow t_rectangle t_ellipse t_polygon | stamp t_measure",
  pages: "insert blank duplicate delete_pages | move_to rotate_l rotate_r | extract split merge | crop resize nup labels",
  forms: "t_fill sign check cross date | t_f_text t_f_checkbox t_f_radio t_f_dropdown t_f_listbox t_f_signature | flatten form_export form_import form_clear",
  protect: "t_redact find_redact apply_redact | password unlock scrub | certify verify",
  convert: "to_word to_excel to_ppt to_images to_text pictures | compress compare from_images",
};
for (const k in BARS) BARS[k] = BARS[k].split(" ");
const shape = { color: "#ad3427", fill: null, width: 2, opacity: 1, dashed: false }, stroke = { color: "#ad3427", width: 2, opacity: 1, dashed: false };
const STYLES = {
  highlight: { color: "#ffe14d", opacity: 1 }, underline: { color: "#1f8f8a", opacity: 1 }, strike: { color: "#ad3427", opacity: 1 }, squiggly: { color: "#ad3427", opacity: 1 }, note: { color: "#f2c230" },
  "text box": { size: 12, color: "#14231d", fill: "#ffffff", width: 1, opacity: 1 }, drawing: { color: "#2f6fd0", width: 2, opacity: 1 }, eraser: { width: 8 }, line: { ...stroke }, arrow: { ...stroke },
  rectangle: { ...shape }, ellipse: { ...shape }, polygon: { ...shape }, measure: { color: "#1f8f8a", width: 1.5, opacity: 1 }, "add text": { family: "Carlito", size: 14, bold: false, italic: false, underlined: false, color: "#14231d", align: "left" },
};
const HINTS = {
  highlight: "Drag across text to highlight it", underline: "Drag across text to underline it", strike: "Drag across text to strike it out", squiggly: "Drag across text to mark it", note: "Click where the note belongs", "text box": "Click, or drag a box, then type",
  "add text": "Click, or drag a column, then type", drawing: "Draw on the page", eraser: "Rub over pen strokes to remove them", polygon: "Click each corner; double-click to finish", measure: "Drag between two points", redact: "Drag over what must go; nothing is removed until you apply",
  crop: "Drag around the part to keep", link: "Drag a box over the words or picture that should be a link", place: "Click to place it. Shift and scroll changes the size", sigbox: "Drag a box where the signature should appear", edit: "Click text to change it; drag it or a picture to move it", field: "Drag a box for the field",
};
if (matchMedia("(pointer: coarse)").matches) {
  for (const k in HINTS) HINTS[k] = HINTS[k].replace(/^Click/, "Tap").replace("double-click", "tap twice");
  HINTS.place = "Tap where it should go"; HINTS.drawing = "Draw with one finger; two fingers move the page"; HINTS.edit = "Tap text to change it; hold it for more choices";
}
const SHORT = { "Edit text and pictures": "Edit", "Remove hidden information": "Hidden info", "Sign with certificate": "Certificate", "Header and footer": "Header, footer", "Find and replace": "Replace", "Compare two PDFs": "Compare", "Remove password": "Unlock", "Set password": "Password", "Insert from file": "Insert", "Move pages to…": "Move to" };
const FAMILY = { "Liberation Sans": "Sans, like Arial", "Liberation Serif": "Serif, like Times New Roman", "Liberation Mono": "Typewriter, like Courier New", Carlito: "Carlito, like Calibri", Caladea: "Caladea, like Cambria", Gelasio: "Gelasio, like Georgia", "Noto Sans Devanagari": "Noto Sans Devanagari (Hindi)" };
const PATTERNS = ["Email addresses", "Phone numbers", "Card numbers", "Dates", "Web links"];
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const keyName = (k) => (MAC ? k.replace("Ctrl+Shift+", "⇧⌘").replace("Ctrl+", "⌘").replace("Alt+", "⌥") : k);
const PDFTYPE = [{ description: "PDF", accept: { "application/pdf": [".pdf"] } }];
const stop = (e) => e?.name === "AbortError";

class View {
  constructor(win, id, state, handle) {
    Object.assign(this, { win, id, handle, mode: "read", state, saved: state.rev, sideOn: null });
    this.canvas = new Canvas(id, state, {
      picked: () => win.view === this && win.syncOptions(), editing: () => { document.getElementById("app").classList.toggle("typing", !!this.canvas?.typing()); win.syncOptions(); }, placed: (k, i, d) => win.placed(this, k, i, d), author: () => settings.get("author", ""),
      menu: (x, y, o) => win.canvasMenu(this, x, y, o), page: (i) => { this.side?.thumbs.current(i); this.grid?.current(i); this.pill?.sync(); },
    });
    this.side = new SidePanel(this);
    this.grid = new PageList(this, 200, true);
    this.pill = this.makePill();
    this.root = el("div.view", {}, this.side.root, el("div.well", {}, this.canvas.root, this.grid.root, this.pill.root));
    this.canvas.setNight(settings.get("night", false));
  }
  makePill() {
    const c = this.canvas, page = el("input", { type: "text", inputmode: "numeric", "aria-label": "Page number" }), total = el("span"), zoom = button("", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      menu([{ title: "Fit width", icon: "fitw", fn: () => c.setFit("width") }, { title: "Fit page", icon: "fitp", fn: () => c.setFit("page") }, null, ...[50, 75, 100, 125, 150, 200, 400, 800].map((z) => ({ title: z + "%", fn: () => { c.fit = null; c.setZoom(z / 100); this.pill.sync(); } }))], r.left - 60, r.top - 400);
    });
    zoom.title = "Zoom level";
    page.onkeydown = (e) => { if (e.key === "Enter") { const n = parseInt(page.value, 10); if (n) c.go(n - 1); c.root.focus(); } };
    page.onfocus = () => page.select();
    page.onblur = () => this.pill.sync();
    const by = (k) => { c.fit = null; c.setZoom(c.zoom * k); this.pill.sync(); };
    return { by, root: el("div.pill", {}, iconButton("up", "Previous page", () => c.go(c.cur - 1)), page, total, iconButton("down", "Next page", () => c.go(c.cur + 1)), el("hr"), iconButton("minus", "Zoom out", () => by(1 / 1.2)), zoom, iconButton("plus", "Zoom in", () => by(1.2))),
      sync: () => { if (document.activeElement !== page) page.value = c.cur + 1; total.textContent = "of " + c.pages.length; zoom.textContent = Math.round(c.zoom * 100) + "%"; } };
  }
  targets() { const l = this.only ?? (this.mode === "pages" ? this.grid.pages() : []); return l.length ? l : [this.canvas.cur]; }
  apply(s) {
    this.state = s;
    this.canvas.apply(s); this.side.apply(s.changed); this.grid.apply(s.changed); this.pill.sync();
    this.side.thumbs.current(this.canvas.cur); this.grid.current(this.canvas.cur);
  }
  get name() { return this.state.name; }
}

const win = {
  views: [], view: null, commands: {}, styles: {}, families: Object.keys(FAMILY), n: 0,
  canKeep: "showOpenFilePicker" in window,

  // ------------------------------------------------------------ commands
  make() {
    const add = (k, title, ic, fn, { key, doc = true, words = "", key2, tool } = {}) => { this.commands[k] = { title, icon: ic, fn, key, doc, words, key2, tool }; };
    const tool = (k, title, ic, name, words = "", key) => add("t_" + k, title, ic, () => this.setTool(name), { words, key, tool: name });
    const V = () => this.view, C = () => this.view.canvas, on = (name, args = {}) => call(name, { doc: V().id, ...args });
    add("open", "Open", "open", () => this.open(), { key: "Ctrl+O", doc: false });
    add("new", "New blank PDF", "blank", () => this.new(), { key: "Alt+N", doc: false });
    add("save", "Save", "save", () => this.save(), { key: "Ctrl+S" });
    add("save_as", "Save as…", "save", () => this.saveAs(), { key: "Ctrl+Shift+S" });
    add("print", "Print", "print", () => this.print(), { key: "Ctrl+P" });
    add("close", "Close this PDF", "close", () => this.close(V()), { key: "Alt+W" });
    add("undo", "Undo", "undo", () => this.undo(), { key: "Ctrl+Z" });
    add("redo", "Redo", "redo", () => this.redo(), { key: "Ctrl+Y", key2: "Ctrl+Shift+Z" });
    add("copy", "Copy", "duplicate", () => this.copy());
    add("select_all", "Select all text", "text", () => C().selectAll(), { key: "Ctrl+A" });
    add("find", "Find", "search", () => this.find(false), { key: "Ctrl+F" });
    add("replace", "Find and replace", "replace", () => this.find(true), { key: "Ctrl+H" });
    add("command", "Search all tools", "command", () => this.palette(), { key: "Ctrl+K", doc: false });
    add("menu", "Menu", "menu", () => this.menu(), { doc: false });
    add("fit_width", "Fit width", "fitw", () => { C().setFit("width"); V().pill.sync(); }, { key: "Ctrl+1" });
    add("fit_page", "Fit page", "fitp", () => { C().setFit("page"); V().pill.sync(); }, { key: "Ctrl+0" });
    add("zoom_in", "Zoom in", "plus", () => V().pill.by(1.2), { key: "Ctrl+=", key2: "Ctrl++" });
    add("zoom_out", "Zoom out", "minus", () => V().pill.by(1 / 1.2), { key: "Ctrl+-" });
    add("two_pages", "Two pages", "double", () => { C().setDouble(!C().double); V().pill.sync(); }, { words: "side by side spread" });
    add("night", "Night pages", "night", () => { settings.put("night", !C().night); this.views.forEach((v) => v.canvas.setNight(settings.get("night"))); }, { words: "dark invert reading" });
    add("theme", "Switch between light and dark", "sun", () => this.theme(), { doc: false, words: "dark mode theme appearance" });
    add("sidebar", "Show or hide the side panel", "sidebar", () => this.sidebar(), { key: "F4" });
    add("present", "Present", "present", () => present(V()), { words: "slide show full screen" });
    add("details", "Details", "info", () => this.details(), { key: "Ctrl+D", words: "properties metadata title author" });
    add("author", "Your name on comments…", "comment", () => this.author(), { doc: false });
    add("own_font", "Add a font from your computer…", "addtext", () => this.ownFont(), { doc: false, words: "typeface ttf otf" });
    add("ocr", "Recognise text", "ocr", () => this.ocr(), { words: "ocr scan searchable" });
    this.commands.read_ocr = { ...this.commands.ocr, hide: true };
    tool("select", "Select", "select", "select", "pointer text", "V"); tool("hand", "Pan", "hand", "hand", "hand move", "H");
    tool("edit", "Edit text and pictures", "edit", "edit", "change content", "E"); tool("addtext", "Add text", "addtext", "add text", "type write", "T");
    add("t_addimage", "Add picture", "image", () => this.addImage(), { words: "image photo insert" });
    tool("link", "Add link", "link", "link", "url web page hyperlink");
    for (const [k, t, ic, n, key] of [["highlight", "Highlight", "highlight", "highlight"], ["underline", "Underline", "underline", "underline"], ["strike", "Strike out", "strike", "strike"], ["squiggly", "Squiggle", "squiggly", "squiggly"], ["note", "Note", "note", "note", "N"], ["textbox", "Text box", "textbox", "text box"],
      ["drawing", "Draw", "pen", "drawing", "D"], ["eraser", "Erase", "eraser", "eraser"], ["line", "Line", "line", "line"], ["arrow", "Arrow", "arrow", "arrow"], ["rectangle", "Rectangle", "rect", "rectangle"], ["ellipse", "Ellipse", "ellipse", "ellipse"], ["polygon", "Polygon", "polygon", "polygon"], ["measure", "Measure", "measure", "measure"]])
      tool(k, t, ic, n, "comment annotate markup", key);
    add("stamp", "Stamp", "stamp", () => this.stamp(), { words: "approved draft confidential" });
    add("crop", "Crop", "crop", () => this.setTool("crop"), { words: "trim margins", tool: "crop" });
    add("watermark", "Watermark", "watermark", () => this.watermark());
    add("header", "Header and footer", "header", () => this.header(), { words: "page numbers date bates" });
    add("background", "Background", "background", () => this.background(), { words: "page colour" });
    add("insert", "Insert from file", "insert", async () => { const fs = await pick(OPENABLE, true); if (fs.length) await on("insert_files", { at: Math.max(...V().targets()) + 1, files: fs.map((f) => [f.name, f.data]) }); });
    add("blank", "Blank page", "blank", () => on("insert_blank", { at: Math.max(...V().targets()) + 1 }), { words: "insert empty" });
    add("duplicate", "Duplicate", "duplicate", () => on("duplicate", { pages: V().targets() }), { words: "copy pages" });
    add("delete_pages", "Delete pages", "delete", async () => { const ps = V().targets(); await on("delete_pages", { pages: ps }); toast.say(`Deleted ${plural(ps.length, "page")}`, "Undo", () => this.undo()); });
    add("move_to", "Move pages to…", "extract", () => this.moveTo(), { words: "order reorder" });
    add("rotate_l", "Rotate left", "rotate_l", () => on("rotate", { pages: V().targets(), by: -90 }), { key: "Alt+L" });
    add("rotate_r", "Rotate right", "rotate_r", () => on("rotate", { pages: V().targets(), by: 90 }), { key: "Alt+R" });
    add("extract", "Extract pages", "extract", () => this.extract(), { words: "save selected" });
    add("split", "Split", "split", () => this.split(), { words: "separate divide" });
    add("merge", "Merge PDFs", "merge", () => this.merge(), { doc: false, words: "combine join" });
    add("resize", "Paper size", "resize", () => this.resizePages(), { words: "a4 letter scale" });
    add("nup", "Pages per sheet", "nup", () => this.nup(), { words: "booklet handout n-up" });
    add("labels", "Page labels", "text", () => this.labels(), { words: "numbering roman" });
    tool("fill", "Fill in", "forms", "select", "form");
    add("sign", "Sign", "sign", async () => { const c = await signature(); if (c) await this.place(c, 150, { label: "Signature" }); }, { words: "signature initials" });
    add("check", "Tick", "check", () => this.place(markCanvas("check"), 12, { label: "Tick", again: true }), { words: "check mark" });
    add("cross", "Cross", "cross", () => this.place(markCanvas("cross"), 12, { label: "Cross", again: true }));
    add("date", "Date", "date", () => { const t = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }), c = textCanvas(t, "96px 'Liberation Sans', sans-serif", "#14231d"); return this.place(c, 12 * c.width / 96, { label: t }); }, { words: "today" });
    for (const [k, t, ic] of [["text", "Text field", "f_text"], ["checkbox", "Tick box", "f_check"], ["radio", "Option button", "f_radio"], ["dropdown", "Drop-down", "f_drop"], ["listbox", "List", "f_list"], ["signature", "Signature field", "f_sig"]]) tool("f_" + k, t, ic, "f_" + k, "form field create");
    add("flatten", "Flatten", "flatten", () => this.flatten(), { words: "print comments and fields onto the page" });
    add("form_export", "Export answers", "export", () => this.formExport(), { words: "form data csv json" });
    add("form_import", "Import answers", "import", async () => { const [f] = await pick(".csv,.json"); if (f) toast.say(`Filled in ${plural(await on("form_read", { name: f.name, data: f.data }), "field")}`); }, { words: "form data csv json" });
    add("form_clear", "Clear form", "clear", () => on("reset_form"), { words: "reset" });
    tool("redact", "Mark to redact", "redact", "redact", "black out hide");
    add("find_redact", "Find and mark", "findredact", () => this.findRedact(), { words: "redact search email phone card" });
    add("apply_redact", "Apply redactions", "apply", () => this.applyRedact());
    add("password", "Set password", "lock", () => this.password(), { words: "encrypt permissions protect" });
    add("unlock", "Remove password", "unlock", () => this.unlock(), { words: "decrypt" });
    add("scrub", "Remove hidden information", "scrub", () => this.scrub(), { words: "metadata sanitise clean" });
    add("certify", "Sign with certificate", "cert", () => { this.setMode("protect"); this.setTool("sigbox"); }, { words: "digital signature pfx" });
    add("verify", "Check signatures", "verify", () => this.verify(), { words: "validate digital" });
    add("to_word", "Word", "word", () => this.export("word"), { words: "export docx convert" });
    add("to_excel", "Excel", "excel", () => this.export("excel"), { words: "export xlsx tables convert" });
    add("to_ppt", "PowerPoint", "ppt", () => this.export("powerpoint"), { words: "export pptx slides convert" });
    add("to_images", "Pictures of pages", "image", () => this.toImages(), { words: "export png jpg jpeg tiff svg convert" });
    add("to_text", "Text or web page", "text", () => this.toText(), { words: "export txt html markdown convert" });
    add("pictures", "Save the pictures", "pictures", () => this.pictures(), { words: "extract images" });
    add("compress", "Compress", "compress", () => this.compress(), { words: "reduce file size smaller" });
    add("compare", "Compare two PDFs", "compare", () => this.compare(), { doc: false, words: "difference changes" });
    add("from_images", "Pictures to PDF", "image", () => this.fromImages(), { doc: false, words: "jpg png create" });
    for (const [n, k, t, ic] of [["compress", "compress", "Make a PDF smaller", "compress"], ["ocr", "ocr", "Make a scan searchable", "ocr"], ["word", "to_word", "Turn a PDF into Word", "word"], ["protect", "password", "Put a password on a PDF", "lock"], ["sign", "sign", "Sign a PDF", "sign"]])
      add("home_" + n, t, ic, async () => { if (await this.open()) await this.run(k); }, { doc: false });
    add("next_hit", "Next match", "down", () => V().side.step(1), { key: "F3" });
    add("prev_hit", "Previous match", "up", () => V().side.step(-1), { key: "Shift+F3" });
    add("delete_sel", "Delete selected object", "delete", () => C().deleteSelected());
  },
  async run(k) {
    const c = this.commands[k], v = this.view;
    if (c.doc && !v) return;
    if (v && !["undo", "redo", "copy", "zoom_in", "zoom_out", "command", "menu"].includes(k)) await v.canvas.commit();
    if (c.tool && c.tool !== "crop") { const m = Object.keys(BARS).find((n) => BARS[n].includes(k)); if (m && !BARS[v.mode].includes(k)) this.setMode(m); }
    await this.guard(c.fn);
    this.syncTools();
  },
  async guard(fn) { try { return await fn(); } catch (e) { if (!stop(e)) toast.fail(e); return undefined; } },
  key(e) {
    if (document.querySelector("dialog[open], .present")) return;
    const typing = e.target.closest?.("input, textarea, select, [contenteditable]"), mod = e.ctrlKey || e.metaKey;
    const name = (mod ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey && !(mod && e.key === "+") ? "Shift+" : "") + (e.altKey && e.code.startsWith("Key") ? e.code.slice(3) : e.key.length === 1 ? e.key.toUpperCase() : e.key);
    const k = Object.keys(this.commands).find((n) => { const c = this.commands[n]; return !c.hide && (c.key === name || c.key2 === name); });
    // pressing a button in a bar rebuilds the bar, which leaves the keyboard with nobody
    if (!k && e.target === document.body && this.view && !mod) return this.view.mode === "pages" ? this.view.grid.key(e) : this.view.canvas.key(e);
    if (!k || (typing && (name.length === 1 || ["undo", "redo", "select_all"].includes(k))) || (!this.view && this.commands[k].doc && !["save", "print"].includes(k))) return;
    if (name.length === 1 && this.view?.mode === "pages" && k !== "t_edit") { /* a letter in the organiser goes to its tool too */ }
    e.preventDefault();
    this.run(k);
  },
  palette() {
    const q = el("input", { type: "search", placeholder: "What do you want to do?", "aria-label": "Search all tools" }), list = el("div.list", { role: "listbox" }), d = el("dialog.palette", {}, q, list);
    let at = 0, found = [];
    const show = () => {
      const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      found = Object.entries(this.commands).filter(([k, c]) => !c.hide && k !== "command" && (this.view ? !k.startsWith("home_") : !c.doc) && w.every((x) => (c.title + " " + c.words).toLowerCase().includes(x)))
        .sort(([, a], [, b]) => (w[0] ? b.title.toLowerCase().startsWith(w[0]) - a.title.toLowerCase().startsWith(w[0]) : 0));
      at = 0;
      list.replaceChildren(...found.map(([k, c], n) => el("button.item", { type: "button", role: "option", onclick: () => { d.close(); this.run(k); }, onpointermove: () => mark(n) }, icon(c.icon), el("span", {}, c.title), c.key ? el("kbd", {}, keyName(c.key)) : null)));
      if (!found.length) list.append(el("p.none", {}, "No tool has that name. Try another word."));
      mark(0);
    };
    const mark = (n) => { list.children[at]?.classList.remove("on"); at = n; list.children[at]?.classList.add("on"); };
    q.oninput = show;
    d.onkeydown = (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { mark(Math.min(found.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))); list.children[at]?.scrollIntoView({ block: "nearest" }); e.preventDefault(); }
      else if (e.key === "Enter" && found[at]) { e.preventDefault(); d.close(); this.run(found[at][0]); }
    };
    d.onclick = (e) => { if (e.target === d) d.close(); };
    d.onclose = () => d.remove();
    document.body.append(d); show(); d.showModal(); q.focus();
  },
  menu() {
    const item = (k) => { const c = this.commands[k]; return { title: c.title, icon: c.icon, key: c.key && keyName(c.key), off: c.doc && !this.view, fn: () => this.run(k) }; };
    const list = ["new", "open", "save", "save_as", "print", "close", null, "find", "replace", "sidebar", "two_pages", "night", "present", null, "details", "author", "own_font", "theme"].map((k) => k && item(k));
    if (this.install) list.push({ title: "Install Quire as an app", icon: "import", fn: () => { this.install.prompt(); this.install = null; } });
    const r = $("#actions .last").getBoundingClientRect();
    menu([...list, null, { title: "About Quire", icon: "info", fn: () => this.about() }], r.right - 300, r.bottom + 4);
  },
  about() {
    form("Quire", [["a", `Version ${VERSION}, for the browser. Your files are opened and changed on this computer and are never uploaded.`, "note"],
      ["b", "Built with MuPDF and PyMuPDF, Pyodide, Tesseract, pyHanko, pdf2docx, python-pptx and openpyxl.", "note"],
      ["c", el("p.note", {}, "Free software under the GNU Affero General Public License 3. You may use, change and share it under the same terms. ", el("a", { href: SOURCE || "LICENCE.txt", target: "_blank", rel: "noopener" }, SOURCE ? "Get the source code" : "Licences")), "node"]], { ok: "Close", cancel: null });
  },

  // ------------------------------------------------------------ the frame
  frame() {
    const mark = (n) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 30 30"); s.setAttribute("width", n); s.innerHTML = MARKSVG; return s; };
    const spine = $("#spine");
    spine.append(el("button.mark", { type: "button", title: "Start screen", "aria-label": "Start screen", onclick: () => this.showHome() }, mark(30)));
    for (const [k, t] of Object.entries(MODES)) { const b = el("button.mode", { type: "button", onclick: () => this.setMode(k) }, icon(k, 22), t); b.dataset.mode = k; spine.append(b); }
    spine.append(el("i.stitch"));
    this.buttons = {};
    for (const k of ["open", "undo", "redo", "save"]) $("#actions").append((this.buttons[k] = iconButton(this.commands[k].icon, this.commands[k].title, () => this.run(k))));
    $("#actions").append(el("button.search", { type: "button", onclick: () => this.run("command"), title: `Search all tools (${keyName("Ctrl+K")})` }, icon("search"), el("span", {}, "Search all tools")), iconButton("menu", "Menu", () => this.run("menu"), ".last"));
  },
  sync() {
    const v = this.view, app = $("#app");
    app.classList.toggle("home-on", !v);
    app.dataset.mode = v?.mode ?? "";
    document.querySelectorAll("#spine .mode").forEach((b) => { b.disabled = !v; b.classList.toggle("on", b.dataset.mode === v?.mode); if (b.dataset.mode === v?.mode) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    const at = $("#spine .mode.on"), st = $("#spine .stitch");
    st.hidden = !at;
    if (at) { st.style.setProperty("--y", at.offsetTop + at.offsetHeight / 2 + "px"); st.style.setProperty("--x", at.offsetLeft + at.offsetWidth / 2 + "px"); }
    for (const k of ["undo", "redo"]) { const w = v?.state[k]; this.buttons[k].disabled = !w; this.buttons[k].title = `${this.commands[k].title}${w ? " " + w.toLowerCase() : ""} (${keyName(this.commands[k].key)})`; }
    for (const k of ["undo", "redo", "save"]) this.buttons[k].hidden = !v;
    $("#tabs").replaceChildren(...this.views.map((w) => {
      const t = el("div.tab" + (w === v ? ".on" : ""), { role: "tab", tabIndex: 0, "aria-selected": String(w === v), title: w.name, onclick: () => this.show(w), onkeydown: (e) => e.key === "Enter" && this.show(w), onauxclick: (e) => e.button === 1 && this.close(w) }, w.state.dirty ? el("i", { title: "Not saved yet" }) : null, el("span", {}, w.name), iconButton("close", `Close ${w.name}`, (e) => { e.stopPropagation(); this.close(w); }));
      return t;
    }));
    $("#tabs .on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    document.title = v ? `${v.state.dirty ? "• " : ""}${v.name} - Quire` : "Quire";
  },
  show(v) {
    if (this.view && this.view !== v) this.view.canvas.commit();
    this.view = v;
    $("#stage").replaceChildren(v.root);
    this.toolbar(); this.sync(); this.placeSide(); this.syncOptions();
    v.canvas.setFit(v.canvas.fit); v.pill.sync(); v.canvas.root.focus({ preventScroll: true });
  },
  async showHome() {
    await this.view?.canvas.commit();
    this.view = null;
    this.sync(); this.syncOptions();
    const h = await home(this);
    if (!this.view) $("#stage").replaceChildren(h);
  },
  setMode(mode) {
    const v = this.view;
    if (!v) return;
    v.canvas.commit();
    const changed = v.mode !== mode;
    v.mode = mode; v.only = null;
    v.canvas.showFields = mode === "forms"; v.canvas.arrange = false;
    this.toolbar(); this.sync(); this.placeSide();
    if (changed || v.canvas.tool === "select") this.setTool({ edit: "edit", protect: "redact" }[mode] ?? "select");
    if (mode === "pages" && changed) { v.grid.pick([v.canvas.cur]); v.grid.auto = String(v.canvas.cur); const it = v.grid.items[v.canvas.cur]; it?.scrollIntoView({ block: "center" }); it?.focus({ preventScroll: true }); }
  },
  leavePages(n) { this.setMode("read"); this.view.canvas.go(n); },
  narrow: matchMedia("(max-width: 760px)"), touchy: matchMedia("(pointer: coarse)").matches,
  placeSide() {
    const v = this.view;
    if (!v) return;
    const on = this.narrow.matches ? !!v.drawer : settings.get("side", true);
    v.root.classList.toggle("side-on", on && v.mode !== "pages");
    v.root.classList.toggle("organise", v.mode === "pages" && v.canvas.tool !== "crop");
  },
  sidebar(on) {
    const v = this.view;
    if (this.narrow.matches) v.drawer = on ?? !v.drawer; else settings.put("side", on ?? !settings.get("side", true));
    this.placeSide();
  },
  closeDrawer() { if (this.narrow.matches && this.view?.drawer) { this.view.drawer = false; this.placeSide(); } },
  toolbar() {
    const v = this.view, bar = $("#tools");
    this.toolButtons = {};
    bar.replaceChildren(...BARS[v.mode].map((k) => {
      if (k === "|") return el("hr");
      const c = this.commands[k], b = el("button", { type: "button", title: c.title + (c.key ? ` (${keyName(c.key)})` : ""), "aria-label": c.title, onclick: () => this.run(k) }, icon(c.icon, 22), el("span", {}, SHORT[c.title] ?? c.title));
      return (this.toolButtons[k] = b);
    }));
    bar.scrollLeft = 0;
    this.syncTools();
  },
  syncTools() {
    const v = this.view;
    if (!v) return;
    for (const [k, b] of Object.entries(this.toolButtons ?? {})) {
      const t = this.commands[k].tool, on = t ? t === v.canvas.tool : k === "two_pages" ? v.canvas.double : k === "night" ? v.canvas.night : null;
      if (on !== null) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
    }
    this.syncOptions();
  },
  setTool(name) {
    const v = this.view, c = v.canvas;
    c.arrange = false;
    c.setTool(name, { ...this.styles[name] });
    this.placeSide();
    if (v.mode !== "pages" || name === "crop") { c.root.focus({ preventScroll: true }); if (name === "crop" && v.mode === "pages") c.go(v.grid.pages()[0] ?? c.cur); }
    this.syncTools();
  },
  modeTool() { this.setTool({ edit: "edit", protect: "redact" }[this.view.mode] ?? "select"); },
  arrange(on) { this.setTool("select"); this.view.canvas.arrange = on; this.syncOptions(); },

  /** The option bar follows what is being typed, then what is selected, then the tool. */
  syncOptions() {
    const o = $("#options"), v = this.view, c = v?.canvas;
    const show = (title, keys = [], actions = [], values = {}) => {
      const ctl = keys.map((k) => this.control(k, values[k], c)).filter(Boolean);
      o.replaceChildren(el("b", {}, title), ...ctl, el("span.gap"), ...actions.map(([ic, t, fn]) => el("button.act", { type: "button", onclick: () => this.guard(fn), onpointerdown: (e) => c.editor && e.preventDefault() }, icon(ic, 18), t)));
      o.hidden = false;
    };
    o.hidden = true;
    if (!v || v.root.classList.contains("organise")) return;
    if (c.editor) {
      const r = c.here(), f = { ...r, underlined: r.underline, align: c.editor.align, family: r.family ?? (c.editor.kind === "para" ? null : r.like) }, done = [["check", "Done", () => c.commit()]];
      return c.editor.kind === "para" || c.editor.kind === "add text" ? show("Text", ["family", "size", "bold", "italic", "underlined", "align", "color"], done, f) : show("Text box", c.editor.kind === "text box" ? ["size", "color"] : [], done, f);
    }
    if (c.sel) {
      const { kind, d } = c.sel, rem = ["delete", "Delete", () => c.deleteSelected()];
      if (kind === "annot") {
        const keys = { Highlight: ["color", "opacity"], Underline: ["color", "opacity"], StrikeOut: ["color", "opacity"], Squiggly: ["color", "opacity"], Text: ["color"], FreeText: ["size", "color", "fill", "width", "opacity"], Stamp: ["opacity"], Redact: [], Line: ["color", "width", "opacity"], Ink: ["color", "width", "opacity"] }[d.type] ?? ["color", "fill", "width", "opacity"];
        return show(NAMES[d.type] ?? d.type, keys, [...(["Redact", "Stamp"].includes(d.type) ? [] : [["edit", "Edit text", () => (d.type === "FreeText" ? c.editBox(d) : this.annotText(v, d))]]), rem], d);
      }
      if (kind === "image") return show("Picture", [], [["rotate_l", "Rotate left", () => this.image(v, d, { turn: 90 })], ["rotate_r", "Rotate right", () => this.image(v, d, { turn: 270 })], ["flip_h", "Flip", () => this.image(v, d, { flip: "h" })], ["replace", "Replace…", () => this.replaceImage(v, d)], ["export", "Save…", () => this.saveImage(v, d)], rem]);
      if (kind === "field") return show(`Field: ${d.name}`, [], [["edit", "Settings…", () => this.fieldSettings(v, d)], rem]);
      return show("Text", [], [["edit", "Edit", () => c.editParagraph(d)], rem]);
    }
    const t = c.tool;
    if (t === "place") return show(this.narrow.matches ? "Tap where it should go" : HINTS.place, [], [["close", "Stop placing", () => this.modeTool()]]);
    if (this.styles[t] || HINTS[t] || t.startsWith("f_")) {
      const acts = [];
      if (t === "redact") call("pending_redactions", { doc: v.id }).then((n) => { if (n && c.tool === "redact" && !c.sel && this.view === v && !o.querySelector(".act")) o.append(el("button.act", { type: "button", onclick: () => this.run("apply_redact") }, icon("apply", 18), `Apply ${plural(n, "redaction")}`)); });
      if (t === "crop") acts.push(["more", "Set margins…", () => this.cropMargins()], ["clear", "Undo cropping", () => call("crop", { doc: v.id, pages: this.all() })]);
      if (t === "polygon") acts.push(["check", "Finish", () => c.endPolygon()]);
      if (t.startsWith("f_")) acts.push(["edit", "Move or change fields", () => this.arrange(true)]);
      return show(HINTS[t] ?? (t.startsWith("f_") ? HINTS.field : ""), Object.keys(STYLES[t] ?? {}), acts, this.styles[t] ?? {});
    }
    if (v.mode === "forms") c.arrange ? show((this.touchy ? "Tap" : "Click") + " a field to move, resize or change it", [], [["check", "Back to filling in", () => this.arrange(false)]]) : show(this.touchy ? "Tap a field to fill it in" : "Click a field to fill it in. Tab goes to the next one", [], [["edit", "Move or change fields", () => this.arrange(true)]]);
  },
  control(k, value, c) {
    const set = (x) => this.option(k, x), keep = (e) => c.editor && e.preventDefault();
    if (k === "color") return colour(value, set, false, "Colour");
    if (k === "fill") return colour(value, set, true, "Fill");
    if (k === "family") {
      const own = c.editor?.kind === "para", s = el("select", { "aria-label": "Font", title: "Font" }, own ? el("option", { value: "" }, "Same as the PDF") : null, this.families.map((f) => el("option", { value: f }, FAMILY[f] ?? f)));
      s.value = value ?? ""; s.onchange = () => set(s.value || null);
      return s;
    }
    if (k === "size" || k === "width" || k === "opacity") {
      const [min, max, step, unit, title] = { size: [1, 400, .5, "pt", "Text size"], width: [0, 40, .5, "pt", "Thickness"], opacity: [5, 100, 5, "%", "Opacity"] }[k];
      const i = el("input", { type: "number", min: String(min), max: String(max), step: String(step), "aria-label": title, value: String(k === "opacity" ? Math.round((value ?? 1) * 100) : Math.round((value ?? 0) * 10) / 10) });
      i.onchange = () => { const n = Math.min(max, Math.max(min, +i.value || min)); set(k === "opacity" ? n / 100 : n); };
      i.onkeydown = (e) => { if (e.key === "Enter") i.onchange(); };
      return el("label.num", { title }, k === "size" ? null : icon({ width: "line", opacity: "watermark" }[k], 16), i, unit);
    }
    if (k === "align") return el("span.set", {}, [["left", "al", "Align left"], ["center", "ac", "Centre"], ["right", "ar", "Align right"], ["justify", "aj", "Justify"]].map(([a, ic, t]) => { const b = iconButton(ic, t, () => set(a), value === a ? ".on" : ""); b.onpointerdown = keep; return b; }));
    const [ic, t] = { bold: ["bold", "Bold"], italic: ["italic", "Italic"], underlined: ["underline", "Underline"], dashed: ["more", "Dashed"] }[k], b = iconButton(ic, t, () => { set(!value); }, value ? ".on" : "");
    b.onpointerdown = keep; b.setAttribute("aria-pressed", !!value);
    return b;
  },
  option(key, value) {
    const c = this.view.canvas, style = (t) => { if (t in this.styles && key in this.styles[t]) { this.styles[t][key] = value; settings.put("styles", this.styles); } };
    if (c.editor) { c.format(key === "underlined" ? "underline" : key, value); if (c.editor.kind !== "para") style(c.tool); return; }
    if (c.sel?.kind === "annot") return void c.do("style_annot", { i: c.sel.d.page, xref: c.sel.d.xref, [key]: value });
    style(c.tool); c.style[key] = value;
    this.syncOptions();
  },

  // ------------------------------------------------------------ files
  async open() {
    let files;
    if (this.canKeep) {
      let hs;
      try { hs = await showOpenFilePicker({ multiple: true, types: [{ description: "PDF and other documents", accept: { "application/pdf": [".pdf"], "application/octet-stream": OPENABLE.split(",").filter((x) => x !== ".pdf") } }] }); } catch (e) { if (stop(e)) return null; throw e; }
      files = await Promise.all(hs.map(async (h) => readFile(await h.getFile(), h)));
    } else files = await pick(OPENABLE, true);
    let v = null;
    for (const f of files) v = (await this.openFile(f)) ?? v;
    return v;
  },
  async openFile({ name, data, handle }, dirty = false) {
    if (handle) for (const v of this.views) if (v.handle && (await v.handle.isSameEntry(handle))) { this.show(v); return v; }
    const id = ++this.n, say = setTimeout(() => toast.busy(this.ready ? `Opening ${name}` : "Getting Quire ready. The first visit takes a little longer"), this.ready ? 350 : 0);
    let s, password = null;
    try {
      for (;;) {
        s = await call("open", { id, name, data, password, dirty });
        clearTimeout(say); toast.hide();
        if (!s.needsPassword) break;
        const r = await form("Password needed", [["pw", "Password", "password", ""]], { ok: "Open", intro: password === null ? `${name} is locked.` : `That password did not work. ${name} is still locked.` });
        if (!r) return null;
        password = r.pw;
      }
    } catch (e) { clearTimeout(say); toast.fail(`${name} could not be opened. ${e.message}`); return null; }
    return this.add(id, s, /\.pdf$/i.test(name) ? handle : null);
  },
  add(id, s, handle = null) {
    const v = new View(this, id, s, handle);
    this.views.push(v);
    this.show(v);
    if (handle) this.remember(v);
    if (s.locked) toast.say("This PDF can be read but not changed.", "Enter owner password", () => this.owner(v), 9000);
    else if (s.signed) toast.say("This PDF is digitally signed. Saving changes will break the signature.", null, null, 8000);
    else if (s.scan) toast.say("This looks like a scan, so its text cannot be selected yet.", "Recognise text", () => this.run("ocr"), 9000);
    return v;
  },
  openNew(data, name, dirty = true) { return this.openFile({ name, data }, dirty); },
  async make_(name, args) { const id = ++this.n, s = await call(name, { id, ...args }); return this.add(id, s); },
  async openRecent(r) {
    await this.guard(async () => {
      if ((await r.handle.queryPermission({ mode: "read" })) !== "granted" && (await r.handle.requestPermission({ mode: "read" })) !== "granted") return;
      let f;
      try { f = await r.handle.getFile(); } catch { throw new Error(`${r.name} is no longer there. It may have been moved or renamed.`); }
      await this.openFile(await readFile(f, r.handle));
    });
  },
  async remember(v) {
    if (!this.canKeep) return;
    const old = await store.all("recent");
    for (const r of old) if (await r.handle.isSameEntry(v.handle).catch(() => false)) await store.drop("recent", r.key);
    let thumb = null;
    if (!v.state.encrypted) { const p = await v.canvas.do("picture", { i: 0, dpi: 40, fmt: "jpg" }).catch(() => null), b = p && (await call("picture", { doc: v.id, i: 0, dpi: 40, fmt: "jpg" }, true)); if (b) thumb = "data:image/jpeg;base64," + btoa(Array.from(b.blob, (x) => String.fromCharCode(x)).join("")); }
    await store.put("recent", crypto.randomUUID?.() ?? String(Date.now()), { name: v.handle.name, handle: v.handle, thumb, when: Date.now() });
    for (const r of old.sort((a, b) => b.when - a.when).slice(29)) await store.drop("recent", r.key);
  },
  async owner(v) {
    const r = await form("Password needed", [["pw", "Password to change", "password", ""]], { ok: "Open", intro: `${v.name} needs its owner password before it can be changed.` });
    if (!r) return false;
    return this.guard(async () => { const s = await call("unlock", { doc: v.id, password: r.pw }); if (s.needsPassword) throw new Error("That password did not work."); v.apply(s); this.sync(); return true; });
  },
  async new() {
    const r = await form("New blank PDF", [["size", "Paper", "choice", PAPER[0][1], PAPER], ["land", "Landscape", "check"], ["n", "Pages", "int", 1, [1, 500]]], { ok: "Create" });
    if (r) { const [w, h] = r.size; await this.make_("blank", { w: r.land ? h : w, h: r.land ? w : h, n: r.n }); }
  },
  async close(v) {
    await v.canvas.commit();
    if (v.state.dirty) {
      const r = await form("Save changes?", [], { ok: "Save", also: ["Close without saving"], intro: `If you close ${v.name} without saving, your changes are lost.` });
      if (!r) return false;
      if (!r.$also && !(await this.save(v))) return false;
    }
    const n = this.views.indexOf(v);
    this.views.splice(n, 1);
    store.drop("recovery", v.recovery); v.gone = true;
    v.canvas.destroy();
    await call("close", { doc: v.id });
    if (this.view === v) { const next = this.views[Math.min(n, this.views.length - 1)]; this.view = null; if (next) this.show(next); else await this.showHome(); } else this.sync();
    return true;
  },
  async save(v = this.view) {
    await v.canvas.commit();
    if (!v.handle) return this.saveAs(v);
    if (v.state.signed && v.state.dirty && !v.warned) {
      if (!(await form("Save over a signed PDF?", [], { ok: "Save anyway", danger: true, intro: "Saving changes breaks the digital signature in this file. To keep the signed original, cancel and use Save as instead." }))) return false;
      v.warned = true;
    }
    if ((await v.handle.queryPermission({ mode: "readwrite" })) !== "granted" && (await v.handle.requestPermission({ mode: "readwrite" })) !== "granted") return this.saveAs(v);
    return this.write(v, v.handle);
  },
  async write(v, handle) {
    return this.guard(async () => {
      const rev = v.state.rev, data = await call("save", { doc: v.id });
      try { const w = await handle.createWritable(); await w.write(data); await w.close(); }
      catch (e) { throw new Error(e.name === "NoModificationAllowedError" ? `${handle.name} is open in another program. Close it there, or save under another name.` : `Could not save: ${e.message}`); }
      v.handle = handle;
      if (v.state.rev === rev) await call("saved", { doc: v.id, name: handle.name });
      store.drop("recovery", v.recovery); v.kept = v.state.rev;
      this.remember(v); this.sync();
      toast.say("Saved", null, null, 2500);
      return true;
    });
  },
  async saveAs(v = this.view) {
    await v.canvas.commit();
    if ("showSaveFilePicker" in window) {
      let h;
      try { h = await showSaveFilePicker({ suggestedName: v.name, types: PDFTYPE }); } catch (e) { if (stop(e)) return false; throw e; }
      return this.write(v, h);
    }
    let name = v.name;
    if (!v.named) { const r = await form("Save as", [["n", "File name", "text", name]], { ok: "Save", intro: "The file goes to your browser’s downloads.", check: (r) => (r.n.trim() ? null : "Type a file name.") }); if (!r) return false; name = r.n.trim().replace(/[<>:"/\\|?*]/g, " "); if (!/\.pdf$/i.test(name)) name += ".pdf"; }
    return this.guard(async () => { download(name, await call("save", { doc: v.id })); v.named = true; await call("saved", { doc: v.id, name }); store.drop("recovery", v.recovery); this.sync(); toast.say("Saved to your downloads", null, null, 3500); return true; });
  },

  // unsaved work is kept in this browser until it is saved
  async keepCopies() {
    for (const v of this.views) {
      if (!v.state.dirty || v.state.rev === v.kept || v.canvas.editor || v.state.encrypted || v.gone) continue;
      const rev = v.state.rev, data = await call("recovery", { doc: v.id }).catch(() => null);
      if (!data || v.gone || !v.state.dirty) continue;
      await store.put("recovery", v.recovery, { name: v.name, data, handle: v.handle ?? null, session: SESSION, when: Date.now() });
      v.kept = rev;
    }
  },
  async offerCopies() {
    const held = navigator.locks ? new Set((await navigator.locks.query()).held.map((l) => l.name)) : new Set(["quire-" + SESSION]), found = (await store.all("recovery")).filter((r) => !held.has("quire-" + r.session));
    if (!found.length) return;
    const r = await form("Bring back unsaved work?", [], { ok: "Bring back", cancel: "Not now", also: ["Delete it"], intro: `Quire closed before ${found.length === 1 ? "this was" : "these were"} saved: ${found.map((f) => f.name).join(", ")}.` });
    if (!r) return;
    for (const f of found) { if (!r.$also) { const v = await this.openFile({ name: f.name, data: f.data }, true); if (!v) continue; v.handle = f.handle; } await store.drop("recovery", f.key); }
    if (!r.$also) this.sync();
  },
  async dropped(dt) {
    const items = [...dt.items].filter((i) => i.kind === "file"), files = await Promise.all(items.map(async (i) => { const plain = i.getAsFile(), h = this.canKeep && i.getAsFileSystemHandle ? await i.getAsFileSystemHandle().catch(() => null) : null; return h?.kind === "directory" ? null : readFile(plain, h ?? undefined); }));
    const good = files.filter(Boolean);
    if (this.view?.mode === "edit" && good.length === 1 && /\.(png|jpe?g|webp|bmp|gif)$/i.test(good[0].name)) return this.guard(() => this.startImage(good[0].data));
    for (const f of good) await this.openFile(f);
  },

  // ------------------------------------------------------------ small commands
  async undo() { const v = this.view; if (v.canvas.editor) return document.execCommand("undo"); await v.canvas.commit(); const s = await call("undo", { doc: v.id }); if (s) toast.say(`Undid: ${s.toLowerCase()}`, "Redo", () => this.redo(), 2500); },
  async redo() { const v = this.view; if (v.canvas.editor) return document.execCommand("redo"); await call("redo", { doc: v.id }); },
  async copy() {
    const c = this.view.canvas, t = c.selectedText();
    if (t) { await navigator.clipboard.writeText(t); toast.say("Copied", null, null, 1500); }
    else if (c.sel?.kind === "image") {
      const { data } = await call("get_image", { doc: this.view.id, i: c.sel.d.page, k: c.sel.d.k }), b = await picture(data), s = sheet(b.width, b.height);
      s.getContext("2d").drawImage(b, 0, 0);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([await toPng(s)], { type: "image/png" }) })]); toast.say("Picture copied", null, null, 1500);
    }
  },
  find(replace) {
    const v = this.view, t = v.canvas.selectedText();
    if (v.mode === "pages") this.setMode("read");
    this.sidebar(true); v.side.rep.hidden = !replace;
    if (t && !t.includes("\n") && t.length < 80) { v.side.query.value = t; v.side.find(); }
    v.side.show("search");
  },
  theme() { const d = document.documentElement.dataset.theme !== "dark"; settings.put("dark", d); document.documentElement.dataset.theme = d ? "dark" : "light"; },
  async author() { const r = await form("Your name on comments", [["n", "Name", "text", settings.get("author", "")]], { ok: "Save", intro: "It is stored in the PDF with each comment you add." }); if (r) settings.put("author", r.n.trim()); },
  async ownFont() {
    const fs = await pick(".ttf,.otf", true);
    for (const f of fs) {
      const r = await call("add_font", { data: f.data });
      const face = new FontFace(r.family, f.data, { weight: r.style.includes("b") ? "700" : "400", style: r.style.includes("i") ? "italic" : "normal" });
      await face.load().then(() => document.fonts.add(face)).catch(() => {});
      this.families = r.families;
      toast.say(`${r.family} is in the font list until you close Quire.`);
    }
    this.syncOptions();
  },
  async details() {
    const v = this.view, d = await call("details", { doc: v.id, i: v.canvas.cur }), m = d.meta;
    const info = `${plural(v.canvas.pages.length, "page")}. This page is ${Math.round(d.w / MM)} × ${Math.round(d.h / MM)} mm. ${human(d.size)}, of which pictures take ${human(d.pictures)}. ${m.format || "PDF"}${v.state.encrypted ? ", password protected" : ""}. Made with ${m.producer || m.creator || "an unnamed program"}.`;
    const keys = ["title", "author", "subject", "keywords"], r = await form("Details", [...keys.map((k) => [k, k[0].toUpperCase() + k.slice(1), "text", m[k]]), ["i", info, "note"]], { ok: "Save details", width: 520 });
    if (r && keys.some((k) => r[k] !== m[k])) await call("set_details", { doc: v.id, ...r });
  },
  all() { return [...this.view.canvas.pages.keys()]; },

  // ------------------------------------------------------------ things a tool asked for
  placed(v, kind, i, d) { return this.guard(() => this.placed_(v, kind, i, d)); },
  async placed_(v, kind, i, d) {
    const c = v.canvas, by = settings.get("author", ""), on = (n, a) => call(n, { doc: v.id, ...a });
    if (kind === "escape") return this.modeTool();
    if (kind === "note") { const r = await form("Note", [["t", "", "multi", ""]], { ok: "Add note" }); if (r?.t.trim()) await on("add_annot", { i, kind: "note", geom: d, text: r.t, author: by, color: this.styles.note.color }); }
    else if (kind === "annot text") await this.annotText(v, d);
    else if (kind === "reply") { const r = await form("Reply", [["t", "", "multi", ""]], { ok: "Reply", intro: d.text || undefined }); if (r?.t.trim()) await on("reply_annot", { i: d.page, xref: d.xref, text: r.t.trim(), author: by || "Me" }); }
    else if (kind === "place") {
      const st = c.style;
      if (st.content) {
        await on("add_image", { i, rect: d, data: st.png });
        this.setTool("edit"); await c.read(i).load;
        const m = [(d[0] + d[2]) / 2, (d[1] + d[3]) / 2], q = c.data.get(i).images.find((x) => Math.hypot((x.rect[0] + x.rect[2]) / 2 - m[0], (x.rect[1] + x.rect[3]) / 2 - m[1]) < 3);
        if (q) c.select({ kind: "image", d: q });
      } else {
        const xref = await on("add_annot", { i, kind: "stamp", geom: d, text: st.label ?? "", author: by, image: st.png });
        if (!st.again) { this.modeTool(); await c.read(i).load; const a = c.data.get(i).annots.find((x) => x.xref === xref); if (a && c.tool !== "redact") c.select({ kind: "annot", d: a }); }
      }
    } else if (kind === "follow") {
      if (d.uri) toast.say(d.uri.slice(0, 90), "Open link", () => (/^(https?:\/\/|mailto:)/i.test(d.uri) ? window.open(d.uri, "_blank", "noopener") : toast.say("Quire opens only web and email links.")), 8000);
      else if (d.page_ >= 0) c.go(d.page_);
    } else if (kind === "link") {
      const r = await form("Add link", [["how", "Goes to", "choice", "web", [["A web or email address", "web"], ["A page in this PDF", "page"]]], ["url", "Address", "text", "", "example.com"], ["page", "Page", "int", 1, [1, c.pages.length]]], { ok: "Add link", check: (r) => (r.how === "web" && !r.url.trim() ? "Type the web address the link should open." : null) });
      if (r) await on("add_link", { i, rect: d, ...(r.how === "web" ? { uri: r.url.trim() } : { page: r.page - 1 }) });
    } else if (kind === "crop") {
      const rect = c.view(i, d).map((x) => x / c.scale), r = await form("Crop", [["w", "Crop", "choice", "this", [["This page", "this"], ["Every page", "all"], ["Odd pages", "odd"], ["Even pages", "even"]]]], { ok: "Crop", intro: "What is outside the box is hidden, not deleted. Undo cropping brings it back." });
      if (r) { await on("crop", { pages: this.all().filter((n) => ({ this: n === i, all: true, odd: n % 2 === 0, even: n % 2 === 1 })[r.w]), rect }); this.modeTool(); }
    } else if (kind.startsWith("f_")) await this.newField(v, kind.slice(2), i, d);
    else if (kind === "sign field") toast.say(`“${d.name}” is a signature field.`, "Sign with certificate", () => this.guard(() => this.certify(v, i, null, d.name)), 8000);
    else if (kind === "sigbox") await this.certify(v, i, d);
  },
  async annotText(v, a) { const r = await form(NAMES[a.type] ?? "Comment", [["t", "", "multi", a.text]], { ok: "Save", intro: a.author ? `By ${a.author}` : undefined }); if (r && r.t !== a.text) await v.canvas.do("style_annot", { i: a.page, xref: a.xref, text: r.t }); },
  async newField(v, kind, i, rect) {
    const names = Object.keys(await call("form_data", { doc: v.id }));
    let n = 1; while (names.includes(`${kind}_${n}`)) n++;
    const rows = [["name", "Name", "text", `${kind}_${n}`]];
    if (["dropdown", "listbox"].includes(kind)) rows.push(["options", "Choices, one per line", "multi", "Option 1\nOption 2"]);
    if (kind === "text") rows.push(["multiline", "Allow several lines", "check", rect[3] - rect[1] > 40], ["size", "Text size (0 fits the box)", "float", 0, [0, 72, "pt"]]);
    if (kind !== "signature") rows.push(["required", "Must be filled in", "check"]);
    const r = await form(this.commands["t_f_" + kind].title, rows, { ok: "Add field", check: (r) => (r.name.trim() ? null : "Give the field a name.") });
    if (r) await call("add_field", { doc: v.id, i, kind, rect, ...r, name: r.name.trim(), options: LIST(r.options) });
  },
  async fieldSettings(v, f) {
    const rows = [["name", "Name", "text", f.name]];
    if (f.options.length) rows.push(["options", "Choices, one per line", "multi", f.options.join("\n")]);
    if (f.kind === "Text") rows.push(["size", "Text size (0 fits the box)", "float", f.size, [0, 72, "pt"]]);
    const r = await form("Field settings", rows, { ok: "Save" });
    if (r) await call("change_field", { doc: v.id, i: f.page, xref: f.xref, name: r.name.trim(), options: LIST(r.options), size: r.size ?? null });
  },
  canvasMenu(v, x, y, o) {
    const c = v.canvas, item = (k) => { const m = this.commands[k]; return { title: m.title, icon: m.icon, key: m.key && keyName(m.key), fn: () => this.run(k) }; }, t = c.selectedText(), d = o?.d;
    if (t && o?.kind !== "annot") {
      const s = t.split(/\s+/).join(" ");
      return menu([{ title: "Copy", icon: "duplicate", fn: () => this.guard(() => this.copy()) }, ...["highlight", "underline", "strike"].map((k) => ({ title: this.commands["t_" + k].title, icon: k, fn: async () => { const old = [c.tool, c.style]; c.tool = k; c.style = this.styles[k]; const p = c.markSelection(); [c.tool, c.style] = old; await p; } })),
        { title: "Mark to redact", icon: "redact", fn: async () => { const [a, b] = c.range(), marks = []; for (let i = a; i <= b; i++) c.lines(i).forEach((r) => marks.push([i, r])); await c.do("mark_redactions", { marks }); } },
        { title: `Find “${s.slice(0, 24)}${s.length > 24 ? "…" : ""}”`, icon: "search", fn: () => this.find(false) }], x, y);
    }
    if (o?.kind === "link") return menu([{ title: "Go to link", icon: "link", fn: () => this.placed(v, "follow", d.page, d) }, { title: "Delete link", icon: "delete", fn: () => c.do("delete_link", { i: d.page, xref: d.xref }) }], x, y);
    if (o) return menu([
      ...(o.kind === "annot" && d.type !== "Redact" ? [{ title: "Edit text…", icon: "edit", fn: () => (d.type === "FreeText" ? c.editBox(d) : this.annotText(v, d)) }, { title: "Reply…", icon: "reply", fn: () => this.placed(v, "reply", d.page, d) }] : []),
      ...(o.kind === "para" ? [{ title: "Edit text", icon: "edit", fn: () => c.editParagraph(d) }] : []),
      ...(o.kind === "image" ? [{ title: "Copy picture", icon: "duplicate", fn: () => this.guard(() => this.copy()) }, { title: "Save picture…", icon: "export", fn: () => this.guard(() => this.saveImage(v, d)) }, { title: "Replace picture…", icon: "replace", fn: () => this.guard(() => this.replaceImage(v, d)) }] : []),
      ...(o.kind === "field" ? [{ title: "Field settings…", icon: "edit", fn: () => this.guard(() => this.fieldSettings(v, d)) }] : []),
      { title: "Delete", icon: "delete", fn: () => c.deleteSelected() }], x, y);
    menu([...["t_select", "t_edit", "t_addtext", "t_note", "sign"].map(item), null, ...["fit_width", "fit_page", "find", "print"].map(item)], x, y);
  },
  pagesMenu(list, x, y) { menu(["rotate_l", "rotate_r", "duplicate", "blank", "insert", "extract", "move_to", null, "delete_pages"].map((k) => k && { title: this.commands[k].title, icon: this.commands[k].icon, fn: () => this.withPages(list, k) }), x, y); },
  async withPages(list, k) { const v = this.view; v.only = list.pages().length ? list.pages() : [v.canvas.cur]; try { await this.run(k); } finally { v.only = null; } },

  // ------------------------------------------------------------ pictures, stamps, signatures
  async addImage() { const [f] = await pick(PICS); if (f) await this.startImage(f.data); },
  async startImage(data) {
    const b = await picture(data), v = this.view, c = sheet(b.width, b.height), known = (data[0] === 0x89 && data[1] === 0x50) || (data[0] === 0xff && data[1] === 0xd8);
    c.getContext("2d").drawImage(b, 0, 0);
    this.setMode("edit");
    await this.place(c, Math.min(b.width * .75, v.canvas.pages[v.canvas.cur][0] * .5), { png: known ? data : undefined, content: true });
  },
  async place(canvas, width, more = {}) {
    const v = this.view;
    if (v.mode === "pages") this.setMode("read");
    const png = more.png ?? (await toPng(canvas)), c = v.canvas;
    c.setTool("place", { ...more, png, src: canvas.toDataURL(), ratio: canvas.height / canvas.width, width_pt: width });
    c.root.focus({ preventScroll: true }); this.syncTools();
  },
  async image(v, d, kw) { d.goal = [...d.rect]; v.canvas.keep = v.canvas.sel; await v.canvas.do("change_image", { i: d.page, k: d.k, ...kw }); },
  async replaceImage(v, d) { const [f] = await pick(PICS); if (f) await this.image(v, d, { stream: f.data }); },
  async saveImage(v, d) { const im = await call("get_image", { doc: v.id, i: d.page, k: d.k }); download("picture." + im.ext, im.data); },
  stamp() {
    const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }), b = this.toolButtons.stamp?.getBoundingClientRect() ?? { left: 300, bottom: 120 }, cap = (t) => t[0] + t.slice(1).toLowerCase();
    menu([...[["APPROVED", "#1e7a4c"], ["DRAFT", "#5d6f8a"], ["CONFIDENTIAL", "#ad3427"], ["FINAL", "#1e7a4c"], ["PAID", "#2f6fd0", today], ["RECEIVED", "#2f6fd0", today], ["REJECTED", "#ad3427"], ["SIGN HERE", "#c47a12"]].map(([t, col, sub]) => { const c = stampCanvas(t, col, sub); c.style.height = "38px"; return { node: c, title: cap(t), fn: () => this.place(c, 150, { label: cap(t) }) }; }), null,
      { title: "Your own words…", icon: "edit", fn: async () => { const r = await form("Your own stamp", [["t", "Words", "text", ""], ["s", "Small line under it", "text", ""], ["c", "Colour", "color", "#ad3427"]], { ok: "Place stamp", check: (r) => (r.t.trim() ? null : "Type the words for the stamp.") }); if (r) await this.place(stampCanvas(r.t.trim(), r.c, r.s.trim()), 150, { label: r.t.trim() }); } },
      { title: "From a picture…", icon: "image", fn: () => this.guard(async () => { const [f] = await pick(PICS); if (!f) return; const p = await picture(f.data), c = sheet(p.width, p.height); c.getContext("2d").drawImage(p, 0, 0); await this.place(c, 150, { label: stem(f.name) }); }) }], b.left, b.bottom + 2);
  },

  // ------------------------------------------------------------ page commands with a dialog
  pages(text) { return call("pages", { doc: this.view.id, text }); },
  async ask(title, rows, opt = {}) {      // a form with a Pages row; comes back with the page list worked out
    const own = opt.check;
    const r = await form(title, rows, { ...opt, check: async (r) => { await this.pages(r.pages); return own?.(r); } });
    return r && { ...r, list: await this.pages(r.pages) };
  },
  async cropMargins() { const r = await this.ask("Crop by margins", [...[["l", "Left"], ["t", "Top"], ["r", "Right"], ["b", "Bottom"]].map(([k, t]) => [k, t, "float", 10, [0, 300, "mm"]]), ["pages", "Pages", "text", "all"]], { ok: "Crop" }); if (r) await call("crop", { doc: this.view.id, pages: r.list, margins: [r.l, r.t, r.r, r.b].map((x) => x * MM) }); },
  async watermark() {
    const r = await this.ask("Watermark", [["text", "Words", "text", "CONFIDENTIAL"], ["file", "Or a picture", "file", null, PICS], ["size", "Text size", "int", 72, [8, 300, "pt"]], ["angle", "Angle", "int", 45, [-90, 90, "°"]], ["opacity", "Opacity", "int", 18, [3, 100, "%"]], ["color", "Colour", "color", "#ad3427"], ["under", "Put it behind the text", "check"], ["pages", "Pages", "text", "all"]], { ok: "Add watermark", check: (r) => (r.text.trim() || r.file ? null : "Type some words or choose a picture.") });
    if (r) await call("watermark", { doc: this.view.id, pages: r.list, text: r.text.trim(), image: r.file?.data ?? null, size: r.size, color: r.color, opacity: r.opacity / 100, angle: r.angle, under: r.under });
  },
  async header() {
    const spots = [["top left", "Top left"], ["top center", "Top centre"], ["top right", "Top right"], ["bottom left", "Bottom left"], ["bottom center", "Bottom centre"], ["bottom right", "Bottom right"]];
    const r = await this.ask("Header and footer", [["i", "Use {page}, {pages}, {date} and {file}; they are filled in on each page.", "note"], ...spots.map(([k, t]) => [k, t, "text", k === "bottom center" ? "Page {page} of {pages}" : ""]), ["start", "First number", "int", 1, [0, 999999]], ["size", "Text size", "float", 9, [4, 48, "pt"]], ["margin", "Distance from edge", "int", 10, [3, 60, "mm"]], ["color", "Colour", "color", "#3c4a44"], ["pages", "Pages", "text", "all"]],
      { ok: "Add to pages", width: 480, check: (r) => (spots.some(([k]) => r[k].trim()) ? null : "Type something in at least one place.") });
    if (r) await call("stamp_lines", { doc: this.view.id, pages: r.list, items: Object.fromEntries(spots.map(([k]) => [k, r[k].trim()])), size: r.size, color: r.color, margin: r.margin * MM, start: r.start });
  },
  async background() { const r = await this.ask("Page background", [["c", "Colour", "color", "#fdf3d8"], ["pages", "Pages", "text", "all"]], { ok: "Apply", intro: "Goes behind the text. A scanned page covers it, because a scan is one picture." }); if (r) await call("background", { doc: this.view.id, pages: r.list, color: r.c }); },
  async moveTo() {
    const v = this.view, ps = v.targets(), n = v.canvas.pages.length, r = await form("Move pages", [["at", "Put them before page", "int", 1, [1, n + 1]]], { ok: "Move", intro: `Moves page${ps.length > 1 ? "s" : ""} ${spell(ps)}. Page ${n + 1} means the end. You can also drag pages.` });
    if (r) await (v.mode === "pages" ? v.grid : v.side.thumbs).move(ps, r.at - 1);
  },
  async extract() {
    const v = this.view, r = await this.ask("Extract pages", [["pages", "Pages", "text", spell(v.targets())], ["remove", "Also remove them from this PDF", "check"], ["sep", "One file for each page", "check"]], { ok: "Extract" });
    if (!r) return;
    if (r.sep) { download(`${stem(v.name)} pages.zip`, await call("parts", { doc: v.id, parts: r.list.map((i) => [`${stem(v.name)} - page ${i + 1}`, [i]]) })); toast.say(`Saved ${plural(r.list.length, "file")} in one zip, in your downloads`); }
    const data = r.sep ? null : await call("extract", { doc: v.id, pages: r.list });
    if (r.remove) await this.guard(() => call("delete_pages", { doc: v.id, pages: r.list }));
    if (data) await this.openNew(data, `${stem(v.name)} - pages ${spell(r.list)}.pdf`);
  },
  async split() {
    const v = this.view, n = v.canvas.pages.length, toc = await call("toc", { doc: v.id }), half = Math.max(1, n >> 1), base = stem(v.name);
    const r = await form("Split into several PDFs", [["how", "Split", "choice", "every", [["After every few pages", "every"], ["At top-level bookmarks", "marks"], ["Into the ranges below", "ranges"], ["By file size", "size"]]], ["n", "Pages in each file", "int", 1, [1, 9999]], ["ranges", "Ranges, separated by ;", "text", `1-${half}; ${Math.min(n, half + 1)}-`], ["mb", "Largest size", "int", 10, [1, 2000, "MB"]]],
      { ok: "Split", width: 480, intro: "You get the parts together in one zip file.", check: async (r) => { if (r.how === "ranges") for (const x of r.ranges.split(";")) await this.pages(x); return r.how === "marks" && !toc.some((t) => t[0] === 1) ? "This PDF has no bookmarks to split at." : null; } });
    if (!r) return;
    const all = this.all(), named = [];
    if (r.how === "every") for (let a = 0; a < n; a += r.n) named.push([null, all.slice(a, a + r.n)]);
    else if (r.how === "ranges") { for (const x of r.ranges.split(";")) if (x.trim()) named.push([null, await this.pages(x)]); }
    else if (r.how === "marks") {
      const s = toc.filter((t) => t[0] === 1).map((t) => [t[1], Math.max(0, t[2] - 1)]);
      if (s[0][1] > 0) s.unshift(["Start", 0]);
      s.forEach(([t, a], k) => named.push([t, all.slice(a, Math.max(a + 1, s[k + 1]?.[1] ?? n))]));
    } else for (const p of await call("size_parts", { doc: v.id, limit: r.mb * 1048576 })) named.push([null, p]);
    download(`${base} parts.zip`, await call("parts", { doc: v.id, parts: named.map(([t, p], k) => [t ? `${base} - ${String(k + 1).padStart(2, "0")} ${t}` : `${base} - part ${k + 1}`, p]) }));
    toast.say(`Saved ${plural(named.length, "file")} in one zip, in your downloads`, null, null, 7000);
  },
  async merge() {
    const v = this.view, start = v && !v.state.encrypted ? [{ name: v.name, data: await call("plain", { doc: v.id }) }] : [];
    const r = await form("Merge PDFs", [["files", "", "files", start, OPENABLE], ["marks", "Add a bookmark for each file", "check", true]], { ok: "Merge", width: 560, intro: "Pictures and Word files can go in too. The result opens as a new PDF.", check: (r) => (r.files.length > 1 ? null : "Add at least two files.") });
    if (r) await this.make_("merge", { files: r.files.map((f) => [f.name, f.data]), marks: r.marks });
  },
  async resizePages() {
    const r = await this.ask("Paper size", [["size", "Paper", "choice", PAPER[0][1], [...PAPER, ["Custom, below", null]]], ["w", "Width", "float", 210, [20, 2000, "mm"]], ["h", "Height", "float", 297, [20, 2000, "mm"]], ["pages", "Pages", "text", "all"]], { ok: "Resize", intro: "Each page is scaled to fit. Comments and form fields become part of the page." });
    if (r) { const [w, h] = r.size ?? [r.w * MM, r.h * MM]; await call("resize", { doc: this.view.id, pages: r.list, w, h }); }
  },
  async nup() { const v = this.view, r = await form("Pages per sheet", [["n", "Pages on each sheet", "choice", 2, [["2", 2], ["4", 4], ["6", 6], ["9", 9]]]], { ok: "Make new PDF" }); if (r) await this.openNew(await call("nup", { doc: v.id, per: r.n }), `${stem(v.name)} - ${r.n} per sheet.pdf`); },
  async labels() {
    const v = this.view, r = await form("Page labels", [["start", "From page", "int", v.canvas.cur + 1, [1, v.canvas.pages.length]], ["style", "Numbering", "choice", "D", [["1, 2, 3", "D"], ["i, ii, iii", "r"], ["I, II, III", "R"], ["a, b, c", "a"], ["A, B, C", "A"], ["No number", ""]]], ["prefix", "Words before", "text", ""], ["first", "First number", "int", 1, [1, 99999]]], { ok: "Set labels", intro: "Labels are the page names PDF readers show. They do not print on the page." });
    if (r) { await call("labels", { doc: v.id, ...r, start: r.start - 1 }); toast.say("Page labels set"); }
  },

  // ------------------------------------------------------------ forms and protection
  async flatten() { const r = await form("Flatten", [["widgets", "Form fields", "check", true], ["annots", "Comments, drawings and stamps", "check", true]], { ok: "Flatten", intro: "They become part of the page and can no longer be changed one by one." }); if (r && (r.widgets || r.annots)) await call("flatten", { doc: this.view.id, ...r }); },
  async formExport() {
    const v = this.view, d = await call("form_csv", { doc: v.id }), r = await form("Export answers", [["f", "File type", "choice", "csv", [["CSV, for Excel", "csv"], ["JSON", "json"]]]], { ok: "Save" });
    if (r) { download(`${stem(v.name)} answers.${r.f}`, d[r.f]); toast.say("Answers saved to your downloads"); }
  },
  async findRedact() {
    const v = this.view, r = await this.ask("Find and mark to redact", [["text", "Words", "text", ""], ...PATTERNS.map((p) => [p, p, "check"]), ["pages", "Pages", "text", "all"]], { ok: "Mark all", intro: "Matches are marked with a red frame so you can check them. Nothing is removed until you apply." });
    if (!r) return;
    const f = await call("find_marks", { doc: v.id, text: r.text.trim(), patterns: PATTERNS.filter((p) => r[p]), pages: r.pages });
    if (!f.n) return toast.say("Nothing on those pages matches.");
    v.canvas.go(f.first); this.syncOptions();
    toast.say(`Marked ${plural(f.n, "place")}`, "Apply redactions", () => this.run("apply_redact"), 9000);
  },
  async applyRedact() {
    const v = this.view, n = await call("pending_redactions", { doc: v.id });
    if (!n) return toast.say("Mark something first: drag over it with Mark to redact.");
    const r = await form(`Apply ${plural(n, "redaction")}?`, [["meta", "Also remove hidden information, such as author and history", "check", true]], { ok: "Remove for good", danger: true, intro: "The text and the parts of pictures under the marks are deleted from the PDF, not just covered. After you save, no one can bring them back." });
    if (!r) return;
    await call("apply_redactions", { doc: v.id });
    if (r.meta) await call("scrub", { doc: v.id, metadata: true, xml_metadata: true, thumbnails: true, javascript: true });
    this.syncOptions(); toast.say("Removed. Save to make it permanent.", "Save as…", () => this.run("save_as"), 8000);
  },
  async password() {
    const v = this.view;
    if (v.state.locked && !(await this.owner(v))) return;
    const r = await form("Set password", [["user", "Password to open", "password", ""], ["again", "Type it again", "password", ""], ["owner", "Password to change", "password", "", "Needed for the limits below"], ["print", "Allow printing", "check", true], ["copy", "Allow copying text", "check", true], ["note", "Allow comments and filling in forms", "check", true], ["mod", "Allow editing", "check"]], {
      ok: "Protect", width: 500, intro: "AES 256-bit encryption, applied when you save. There is no way back in without the password, so keep it somewhere safe.",
      check: (r) => (!r.user && !r.owner ? "Type at least one password." : r.user !== r.again ? "The two opening passwords are not the same." : r.owner && r.owner === r.user ? "The two passwords must differ, or anyone who can open the file can also change it." : null) });
    if (!r) return;
    const perms = r.owner ? 512 | (r.print ? 4 | 2048 : 0) | (r.copy ? 16 : 0) | (r.note ? 32 | 256 : 0) | (r.mod ? 8 | 1024 : 0) : 4095;
    await call("protect", { doc: v.id, user: r.user, owner: r.owner || r.user, perms });
    toast.say("The password takes effect when you save.", "Save", () => this.run("save"), 8000);
  },
  async unlock() {
    const v = this.view;
    if (v.state.locked && !(await this.owner(v))) return;
    if (!v.state.encrypted) return toast.say("This PDF has no password.");
    await call("unprotect", { doc: v.id });
    toast.say("The password goes away when you save.", "Save", () => this.run("save"), 8000);
  },
  async scrub() {
    const r = await form("Remove hidden information", [["metadata", "Author, title and other details", "check", true], ["javascript", "Scripts", "check", true], ["thumbnails", "Stored page previews", "check", true], ["hidden_text", "Invisible text, including recognised text on scans", "check"], ["embedded_files", "Attached files", "check"], ["remove_links", "Links", "check"], ["reset_responses", "Replies to comments", "check"]], { ok: "Remove", intro: "Things a reader does not see but the file still carries." });
    if (r) { await call("scrub", { doc: this.view.id, ...r, xml_metadata: r.metadata, attached_files: r.embedded_files }); toast.say("Removed. Save to make it permanent.", "Save", () => this.run("save"), 6000); }
  },
  async certify(v, i, rect, field = null) {
    if (v.state.encrypted) throw new Error("Remove the password before signing with a certificate.");
    const r = await form("Sign with certificate", [["how", "Certificate", "choice", this.pfx ? "have" : "new", [["Use a certificate file", "have"], ["Make one for me", "new"]]], ["pfx", "Certificate file", "file", this.pfx ?? null, ".pfx,.p12"], ["name", "Your name (for a new one)", "text", settings.get("author", "")], ["pw", "Certificate password", "password", ""], ["reason", "Reason, if any", "text", ""], ["place", "Place, if any", "text", ""]], {
      ok: "Sign and save", width: 540, intro: "Shows if the PDF is changed after you sign. One made here proves the file is unchanged, but other people’s readers will say they do not know who made it. For that you need a certificate from an authority.",
      check: (r) => (r.how === "new" ? (!r.name.trim() ? "Type the name to put on the certificate." : r.pw.length < 4 ? "Choose a password of at least 4 characters for the certificate." : null) : r.pfx ? null : "Choose your certificate file (.pfx or .p12).") });
    if (!r) return;
    let pfx = r.pfx;
    if (r.how === "new") {
      const m = await this.job("identity", "Making your certificate", { name: r.name.trim(), password: r.pw }, []);
      if (!m) return;
      pfx = { name: r.name.trim() + ".pfx", data: m.files[0].data };
      download(pfx.name, pfx.data);
    }
    const data = await call("signed_bytes", { doc: v.id }), box = rect && (await call("sig_box", { doc: v.id, i, rect }));
    const m = await this.job("sign", "Signing", { password: r.pw, page: i, box, reason: r.reason.trim(), location: r.place.trim(), field }, [{ name: v.name, data }, pfx]);
    if (!m) return;
    this.pfx = pfx;
    const name = `${stem(v.name)} signed.pdf`;
    download(name, m.files[0].data);
    await this.openNew(m.files[0].data, name, false);
    toast.say(r.how === "new" ? "Signed. The signed PDF and your certificate file are in your downloads; keep the certificate for next time." : "Signed and saved to your downloads", "Check signatures", () => this.run("verify"), 10000);
  },
  async verify() {
    const v = this.view, data = await call("signed_bytes", { doc: v.id }), m = await this.job("verify", "Checking signatures", {}, [{ name: v.name, data }]);
    if (!m) return;
    if (!m.result.length) return toast.say("There are no digital signatures in this PDF.");
    form("Signatures", m.result.map((s, n) => {
      const ok = s.intact && s.whole;
      return ["s" + n, el("div.sig" + (ok ? "" : ".bad"), {}, icon(ok ? "verify" : "close", 24), el("div", {}, el("b", {}, `${s.signer}, ${s.when || "no date"}`), el("p", {}, ok && s.last ? "Unchanged since it was signed." : ok ? "The signed version is intact. Something was added later." : "Changed after signing, or the signature is damaged."), el("p", {}, "Quire in the browser cannot confirm who the signer is. The desktop app and Adobe Reader can check the certificate’s authority."))), "node"];
    }), { ok: "Close", cancel: null, width: 500 });
  },

  // ------------------------------------------------------------ slow work
  async job(name, words, args, files) {
    if (this.working) throw new Error("Something is still being worked on. Wait for it to finish, or stop it.");
    const j = (this.working = E.job(name, args, files, (s) => s.state === "working" && step(s.done, s.total, s.note))), step = toast.busy(words, () => j.stop());
    try { const m = await j.done; if (m) toast.hide(); else toast.say("Stopped", null, null, 2000); return m; } finally { this.working = null; }
  },
  async source() { return [{ name: "in.pdf", data: await call("plain", { doc: this.view.id }) }]; },
  got(file, name, words) { download(name, file.data); toast.say(words + " It is in your downloads.", "Save again", () => download(name, file.data), 9000); },
  async export(kind) {
    const [ext, title, intro] = { word: ["docx", "Word", "Text, tables and pictures become editable. Complicated layouts may need tidying."], excel: ["xlsx", "Excel", "Each table goes on its own sheet. Pages without a table are laid out in columns."], powerpoint: ["pptx", "PowerPoint", "Each page becomes a slide with editable text over the page’s artwork."] }[kind], v = this.view;
    const r = await this.ask(`Save as ${title}`, [["pages", "Pages", "text", "all"]], { ok: "Convert", intro });
    if (!r) return;
    const m = await this.job(kind, `Making the ${title} file`, { ext, pages: r.list }, await this.source());
    if (m) this.got(m.files[0], `${stem(v.name)}.${ext}`, `${title} file ready.`);
  },
  async toImages() {
    const v = this.view, r = await this.ask("Save pages as pictures", [["fmt", "Format", "choice", "png", [["PNG, sharp", "png"], ["JPEG, smaller", "jpg"], ["TIFF", "tiff"], ["WebP", "webp"], ["SVG, scalable", "svg"]]], ["dpi", "Resolution", "choice", 150, [["Screen, 96 dpi", 96], ["Good, 150 dpi", 150], ["Print, 300 dpi", 300], ["Fine print, 600 dpi", 600]]], ["pages", "Pages", "text", "all"]], { ok: "Save pictures" });
    if (r) this.bunch(await this.job("images", "Saving pictures", { stem: stem(v.name), pages: r.list, fmt: r.fmt, dpi: r.dpi }, await this.source()), v);
  },
  async pictures() { const v = this.view; this.bunch(await this.job("pictures", "Collecting pictures", { stem: stem(v.name) }, await this.source()), v); },
  bunch(m, v) { if (!m) return; if (!m.files.length) return toast.say("There are no pictures in this PDF."); const f = m.files[0], n = m.result.files; this.got(f, n > 1 ? `${stem(v.name)} pictures.zip` : f.name, n > 1 ? `${n} pictures ready, in one zip.` : "Picture ready."); },
  async toText() {
    const v = this.view, r = await form("Save text", [["fmt", "File type", "choice", "txt", [["Plain text", "txt"], ["Web page", "html"], ["Markdown", "md"]]]], { ok: "Save" });
    if (!r) return;
    const m = await this.job("text", "Saving text", { ext: r.fmt, pages: this.all(), fmt: r.fmt }, await this.source());
    if (m) this.got(m.files[0], `${stem(v.name)}.${r.fmt}`, "Text ready.");
  },
  async compress() {
    const v = this.view, r = await form("Compress", [["level", "Aim for", "choice", [150, 72], [["Good for screen and office printing", [150, 72]], ["Smallest file, softer pictures", [96, 45]], ["Light touch, best quality", [220, 85]]]], ["gray", "Turn pictures grey", "check"]], { ok: "Compress", intro: "Makes a smaller copy. The PDF you have open stays as it is." });
    if (!r) return;
    const [src, d] = [await this.source(), await call("details", { doc: v.id, i: 0 })], a = v.state.dirty ? src[0].data.length : Math.min(d.size, src[0].data.length), m = await this.job("compress", "Making it smaller", { ext: "pdf", dpi: r.level[0], quality: r.level[1], gray: r.gray }, src);
    if (!m) return;
    const f = m.files[0], b = f.data.length, name = `${stem(v.name)} small.pdf`;
    if (b > a * .98) return toast.say("This PDF is already about as small as it gets.", null, null, 8000);
    download(name, f.data);
    toast.say(`${human(a)} is now ${human(b)}, ${Math.round(100 - 100 * b / a)}% smaller. It is in your downloads.`, "Open it", () => this.openNew(f.data, name, false), 10000);
  },
  async compare() {
    const v = this.view, a0 = v ? { name: v.name, data: await call("plain", { doc: v.id }) } : null;
    const r = await form("Compare two PDFs", [["a", "Before", "file", a0, ".pdf"], ["b", "After", "file", null, ".pdf"]], { ok: "Compare", width: 560, intro: "Opens a side-by-side copy. Words taken out are red on the left, words put in are green on the right.", check: (r) => (r.a && r.b ? null : "Choose both files.") });
    if (!r) return;
    const m = await this.job("compare", "Comparing", {}, [r.a, r.b]);
    if (!m) return;
    await this.openNew(m.files[0].data, "Comparison.pdf");
    toast.say(m.result.removed || m.result.added ? `${m.result.removed} words taken out, ${m.result.added} put in` : "The words are the same in both.", null, null, 9000);
  },
  async fromImages() {
    const r = await form("Pictures to PDF", [["files", "", "files", [], PICS], ["size", "Page size", "choice", null, [["Same as each picture", null], ...PAPER]], ["margin", "Margin", "int", 0, [0, 60, "mm"]]], { ok: "Make PDF", width: 560, check: (r) => (r.files.length ? null : "Add at least one picture.") });
    if (r) await this.make_("from_images", { files: r.files.map((f) => [f.name, f.data]), size: r.size, margin: r.margin });
  },
  async ocr() {
    const v = this.view, r = await this.ask("Recognise text", [["lang", "Language on the page", "choice", settings.get("lang", "eng"), [["English", "eng"], ["Hindi", "hin"], ["Hindi and English", "hin+eng"]]], ["pages", "Pages", "text", "all"], ["force", "Include pages that already have text", "check"]], { ok: "Recognise", intro: "Adds invisible text over a scan, so you can search, select and copy it. It happens on this computer." });
    if (!r) return;
    settings.put("lang", r.lang);
    let stopped = false;
    const rev = v.state.rev, out = [], step = toast.busy("Reading the pages", () => { stopped = true; E.stopReading(); toast.say("Stopped", null, null, 2000); });
    for (const [n, i] of r.list.entries()) {
      step(n, r.list.length, `Reading page ${i + 1}`);
      if (!r.force && (await call("has_text", { doc: v.id, i }))) continue;
      const [w, h] = v.canvas.pages[i], dpi = Math.min(300, Math.floor(72 * Math.sqrt(25e6 / (w * h)))), p = await call("picture", { doc: v.id, i, dpi }, true);
      if (stopped) return;
      const words = await Promise.race([E.recognise(r.lang, new Blob([p.blob], { type: "image/png" })), new Promise((ok) => { const t = setInterval(() => { if (stopped || out.done) { clearInterval(t); ok(null); } }, 200); })]);
      if (stopped || !words) return;
      out.push([i, words.map(([t, x, y, a, b]) => [t, ...[x, y, a, b].map((q) => q * w / p.w)])]);
    }
    out.done = true; toast.hide();
    if (!out.length) return toast.say("Those pages already have text. Tick “Include pages that already have text” to do them anyway.", null, null, 8000);
    if (!this.views.includes(v)) return;
    if (v.state.rev !== rev) throw new Error("You changed the PDF while its text was being read. Run it again.");
    const n = await call("add_words", { doc: v.id, pages: out });
    toast.say(`Found ${plural(n, "word")} on ${plural(out.length, "page")}. You can now search and select them.`, null, null, 7000);
  },
  async print() {
    const v = this.view;
    if (!v.state.can_print) throw new Error("This PDF does not allow printing.");
    const r = await this.ask("Print", [["pages", "Pages", "text", "all"]], { ok: "Print…", intro: "Your browser’s print window opens next, for the printer and number of copies." });
    if (!r) return;
    const dpi = r.list.length <= 30 ? 300 : r.list.length <= 120 ? 200 : 150, step = toast.busy("Preparing pages", () => { off = true; }), urls = [];
    let off = false, css = "", body = "";
    for (const [n, i] of r.list.entries()) {
      if (off) return toast.say("Stopped", null, null, 2000);
      step(n, r.list.length);
      const [w, h] = v.canvas.pages[i], p = await call("picture", { doc: v.id, i, dpi, fmt: "jpg" }, true), u = URL.createObjectURL(new Blob([p.blob], { type: "image/jpeg" })), k = `s${Math.round(w)}x${Math.round(h)}`;
      urls.push(u);
      if (!css.includes(k + "{")) css += `@page ${k}{size:${w}pt ${h}pt;margin:0}.${k}{page:${k};width:${w}pt;height:${h - .5}pt}`;
      body += `<img class="${k}" src="${u}">`;
    }
    toast.hide();
    $("#printer")?.remove();
    const f = el("iframe", { id: "printer", title: "Pages to print", style: { position: "fixed", width: "1px", height: "1px", opacity: 0, border: 0, right: 0, bottom: 0 } });
    f.srcdoc = `<!doctype html><title>${v.name.replace(/[<&]/g, "")}</title><style>html,body{margin:0}img{display:block;break-after:page}${css}</style>${body}`;
    f.onload = async () => { await Promise.all([...f.contentDocument.images].map((i) => i.decode().catch(() => {}))); f.contentWindow.focus(); this.printing?.(f) ?? f.contentWindow.print(); setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 600000); };
    document.body.append(f);
  },
};
const LIST = (t) => { const l = (t ?? "").split("\n").map((x) => x.trim()).filter(Boolean); return l.length ? l : null; };
const MARKSVG = `<path fill="#8fb7a8" d="M15 5 3 2 3 22 15 27zM15 5 27 2 27 22 15 27z"/><path fill="#c3dbd1" d="M15 7.7 5.7 4.7 5.7 23.5 15 27zM15 7.7 24.3 4.7 24.3 23.5 15 27z"/><path fill="#ffffff" d="M15 10.4 8.4 7.4 8.4 25 15 27zM15 10.4 21.6 7.4 21.6 25 15 27z"/><path d="M15 13v3M15 19.5v3" stroke="#e3a72f" stroke-width="1.9" stroke-linecap="round"/>`;
const SESSION = crypto.randomUUID?.() ?? String(Math.random()).slice(2);

// ---------------------------------------------------------------- start
win.make(); win.frame();
{
  const kept = settings.get("styles", {});
  for (const k in STYLES) win.styles[k] = { ...STYLES[k], ...Object.fromEntries(Object.entries(kept[k] ?? {}).filter(([n]) => n in STYLES[k])) };
}
E.listen((id, s) => { const v = win.views.find((w) => w.id === id); if (v) { v.apply(s); win.sync(); if (!v.canvas.editor && v === win.view) win.syncOptions(); } });
E.onNote((t) => { win.note = t; });
addEventListener("keydown", (e) => win.key(e));
addEventListener("beforeunload", (e) => { if (win.views.some((v) => v.state.dirty)) { win.keepCopies(); e.preventDefault(); } });
addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); document.body.classList.add("dropping"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
addEventListener("drop", (e) => { document.body.classList.remove("dropping"); if (e.dataTransfer.files.length) { e.preventDefault(); win.dropped(e.dataTransfer); } });
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); win.install = e; });
win.narrow.addEventListener("change", () => { win.placeSide(); win.sync(); });
// The phone's keyboard covers the page without telling it, so the window is made to end above it.
const see = window.visualViewport;
if (win.touchy && see) {
  const fit = () => { if (see.scale > 1.02) return; document.documentElement.style.setProperty("--seen", see.height + "px"); if (win.view?.canvas.typing()) { scrollTo(0, 0); win.view.canvas.reveal(); } };
  see.addEventListener("resize", fit); see.addEventListener("scroll", fit); fit();
}
navigator.locks?.request("quire-" + SESSION, () => new Promise(() => {}));
window.launchQueue?.setConsumer(async (p) => { for (const h of p.files ?? []) await win.openFile(await readFile(await h.getFile(), h)); });
if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch((e) => console.warn(e));
setInterval(() => win.keepCopies(), 20000);
Object.defineProperty(View.prototype, "recovery", { get() { return `${SESSION}-${this.id}`; } });
void closeMenu; void MARK;

win.showHome();
win.starting = (async () => {
  // on a first visit, wait a moment for the offline helper, so that what is downloaded now is kept
  const sw = navigator.serviceWorker;
  if (sw && isSecureContext && !sw.controller) await Promise.race([new Promise((ok) => sw.addEventListener("controllerchange", ok, { once: true })), new Promise((ok) => setTimeout(ok, 2500))]);
  E.start();
  await call("date"); win.ready = true;
  const r = await E.loadFonts(); win.families = r;
  await win.offerCopies();
})().catch((e) => toast.fail(e));
window.quire = win;
