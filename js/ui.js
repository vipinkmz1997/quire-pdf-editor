// Small building blocks: elements, icons, messages, menus and dialogs.
import ICONS from "./icons.js";

export const $ = (s, root = document) => root.querySelector(s);

export function el(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split(".");
  const e = document.createElement(name || "div");
  if (cls.length) e.className = cls.join(" ");
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(e.style, v);
    else if (k in e && k !== "list" && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}

export function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 20 20");
  s.setAttribute("width", size); s.setAttribute("height", size);
  s.setAttribute("aria-hidden", "true"); s.classList.add("icon");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONS[name] ?? "");
  s.append(p);
  return s;
}

export const button = (label, fn, cls = "") => el("button" + cls, { type: "button", onclick: fn }, label);
export const iconButton = (ic, title, fn, cls = "") => el("button.ib" + cls, { type: "button", title, "aria-label": title, onclick: fn }, icon(ic));

export const human = (n) => (n < 1024 ? `${n} bytes` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
export const spell = (pages) => {
  const out = [];
  for (const i of [...pages].sort((a, b) => a - b)) {
    if (out.length && out.at(-1)[1] === i - 1) out.at(-1)[1] = i;
    else out.push([i, i]);
  }
  return out.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}-${b + 1}`)).join(", ");
};
export const stem = (name) => name.replace(/\.[^.]+$/, "");
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------------------------------------------------------------- settings
export const settings = {
  get(k, or) { try { return JSON.parse(localStorage.getItem("quire." + k)) ?? or; } catch { return or; } },
  put(k, v) { try { localStorage.setItem("quire." + k, JSON.stringify(v)); } catch { /* private window */ } },
};

// ---------------------------------------------------------------- messages at the bottom
let hide;
export const toast = {
  say(text, action, fn, ms = 4500) {
    const t = $("#toast");
    clearTimeout(hide);
    t.replaceChildren(el("span", {}, text));
    if (action) t.append(button(action, () => { toast.hide(); fn(); }, ".link"));
    t.append(iconButton("close", "Dismiss", toast.hide));
    t.classList.add("on");
    if (ms) hide = setTimeout(toast.hide, ms);
  },
  fail(e) { if (e?.gone) return; console.warn(e); toast.say(String(e?.message ?? e).slice(0, 260), null, null, 10000); },
  busy(text, stop) {
    const t = $("#toast");
    clearTimeout(hide);
    const note = el("span", {}, text), bar = el("progress");
    t.replaceChildren(note, bar);
    if (stop) t.append(button("Stop", stop, ".link"));
    t.classList.add("on");
    return (done, total, words) => {
      if (words) note.textContent = words;
      if (total) { bar.max = total; bar.value = done; } else bar.removeAttribute("value");
    };
  },
  hide() { clearTimeout(hide); $("#toast").classList.remove("on"); },
};

// ---------------------------------------------------------------- menus
let openMenu;
export function menu(items, x, y, from) {
  closeMenu();
  const m = el("div.menu", { role: "menu" });
  for (const it of items) {
    if (!it) { m.append(el("hr")); continue; }
    const b = el("button", { type: "button", role: "menuitem", disabled: !!it.off, onclick: () => { closeMenu(); it.fn(); } });
    if (it.node) b.append(it.node); else b.append(it.icon ? icon(it.icon, 18) : el("i"), el("span", {}, it.title));
    if (it.node && it.title) b.setAttribute("aria-label", it.title);
    if (it.key) b.append(el("kbd", {}, it.key));
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + "px";
  m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + "px";
  const list = [...m.querySelectorAll("button:not(:disabled)")];
  m.onkeydown = (e) => {
    const n = list.indexOf(document.activeElement);
    if (e.key === "ArrowDown") list[(n + 1) % list.length].focus();
    else if (e.key === "ArrowUp") list[(n - 1 + list.length) % list.length].focus();
    else if (e.key === "Escape") closeMenu();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  openMenu = { m, back: from ?? document.activeElement };
  list[0]?.focus();
}
export function closeMenu() {
  if (!openMenu) return;
  const { m, back } = openMenu;
  openMenu = null;
  m.remove(); back?.focus?.({ preventScroll: true });
}
addEventListener("pointerdown", (e) => { if (openMenu && !openMenu.m.contains(e.target)) closeMenu(); }, true);

// ---------------------------------------------------------------- files
export function pick(accept, multiple = false) {
  return new Promise((done) => {
    const i = el("input", { type: "file", accept, multiple, style: { display: "none" } });
    i.onchange = async () => { const fs = await Promise.all([...i.files].map(readFile)); i.remove(); done(fs); };
    i.oncancel = () => { i.remove(); done([]); };
    document.body.append(i);
    i.click();
  });
}
export const readFile = async (f, handle) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()), handle });
const TYPES = { pdf: "application/pdf", zip: "application/zip", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", png: "image/png", jpg: "image/jpeg", csv: "text/csv", json: "application/json", txt: "text/plain", html: "text/html", md: "text/markdown" };
export function download(name, data) {
  const type = TYPES[name.split(".").pop().toLowerCase()] ?? "application/octet-stream";
  const a = el("a", { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------------------------------------------------------------- colour
export const SWATCHES = ["#14231d", "#5d6f8a", "#ad3427", "#c47a12", "#e3a72f", "#ffe14d", "#1e7a4c", "#1f8f8a", "#2f6fd0", "#7a4fa3", "#ffffff"];
export function colour(value, fn, none = false, title = "Colour") {
  const dot = el("i.dot");
  const show = (v) => { dot.style.background = v || "transparent"; dot.classList.toggle("none", !v); };
  const b = el("button.colour", { type: "button", title, "aria-label": title }, dot, title);
  b.value = value ?? "";
  show(value);
  const set = (v) => { b.value = v ?? ""; show(v); fn?.(v); };
  b.onclick = () => {
    const box = el("div.swatches");
    for (const c of SWATCHES) box.append(el("button", { type: "button", title: c, "aria-label": c, style: { background: c }, onclick: () => { closeMenu(); set(c); } }));
    if (none) box.append(el("button.none", { type: "button", title: "None", "aria-label": "None", onclick: () => { closeMenu(); set(null); } }));
    const own = el("input", { type: "color", value: b.value || "#14231d", "aria-label": "Another colour" });
    own.onchange = () => { closeMenu(); set(own.value); };
    box.append(own);
    const r = b.getBoundingClientRect(), m = el("div.menu.pop", {}, box);
    closeMenu();
    (b.closest("dialog") ?? document.body).append(m);
    m.style.left = Math.max(6, Math.min(r.left, innerWidth - 250)) + "px";
    m.style.top = Math.min(r.bottom + 6, innerHeight - 110) + "px";
    openMenu = { m, back: b };
    m.onkeydown = (e) => { if (e.key === "Escape") { closeMenu(); e.preventDefault(); e.stopPropagation(); } };
    box.firstChild.focus();
  };
  return b;
}

// ---------------------------------------------------------------- dialogs
/**
 * rows: [key, label, kind, value, options]. Kinds: text, password, multi, choice, check, int, float, color, file, files, note, node.
 * Resolves to the values, or null when cancelled. check(values) may return a line that explains what is missing.
 */
export function form(title, rows, { ok = "Done", intro, check, danger, width, cancel = "Cancel", also } = {}) {
  return new Promise((done) => {
    const get = {}, body = el("div.rows"), problem = el("p.problem", { role: "alert" });
    for (const [key, label, kind, value, extra] of rows) {
      const id = "f_" + key;
      if (kind === "note") { body.append(el("p.note", {}, label)); continue; }
      if (kind === "node") { body.append(label); if (value) get[key] = value; continue; }
      if (kind === "check") {
        const i = el("input", { type: "checkbox", id, checked: !!value });
        get[key] = () => i.checked;
        body.append(el("label.check", {}, i, label));
        continue;
      }
      let i;
      if (kind === "multi") { i = el("textarea", { id, rows: 5 }); i.value = value ?? ""; get[key] = () => i.value; }
      else if (kind === "choice") {
        i = el("select", { id }, extra.map(([t, v], n) => el("option", { value: String(n), selected: JSON.stringify(v) === JSON.stringify(value) }, t)));
        get[key] = () => extra[+i.value][1];
      } else if (kind === "int" || kind === "float") {
        const [min, max, unit] = extra ?? [];
        const n = el("input", { id, type: "number", min: String(min), max: String(max), step: kind === "int" ? "1" : "any", value: String(value ?? 0) });
        i = el("span.unit", {}, n, unit ? el("span", {}, unit.trim()) : null);
        get[key] = () => Math.min(max, Math.max(min, kind === "int" ? Math.round(+n.value || 0) : +n.value || 0));
      } else if (kind === "color") { i = colour(value); i.id = id; get[key] = () => i.value; }
      else if (kind === "file") {
        let f = value ?? null;
        const name = el("span", {}, f?.name ?? "Nothing chosen");
        i = el("span.file", {}, name, button("Browse…", async () => { const [g] = await pick(extra); if (g) { f = g; name.textContent = g.name; } }));
        get[key] = () => f;
      } else if (kind === "files") {
        i = fileList(value ?? [], extra); get[key] = i.files;
      } else {
        i = el("input", { id, type: kind === "password" ? "password" : "text", placeholder: extra ?? "", autocomplete: kind === "password" ? "new-password" : "off" });
        i.value = value ?? ""; get[key] = () => i.value;
      }
      body.append(label ? el("div.row", {}, el("label", { for: id }, label), i) : i);
    }
    const go = el("button.main" + (danger ? ".danger" : ""), { type: "submit" }, ok);
    const f = el("form", { method: "dialog" }, el("h2", {}, title), intro ? el("p.intro", {}, intro) : null, body, problem,
      el("div.buttons", {}, also ? button(also[0], () => { d.close(); done({ $also: true }); }) : null, cancel ? button(cancel, () => d.close()) : null, go));
    const d = el("dialog", { style: width ? { width: `min(${width}px, 94vw)` } : {} }, f);
    let result = null;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(Object.entries(get).map(([k, g]) => [k, g()]));
      try { const why = await check?.(v); if (why) throw new Error(why); } catch (x) { problem.textContent = x.message; return; }
      result = v; d.close();
    };
    d.onclose = () => { d.remove(); done(result); };
    document.body.append(d);
    d.showModal();
    const first = body.querySelector("input:not([type=checkbox]):not([type=color]), textarea, select");
    if (first && !matchMedia("(pointer: coarse)").matches) { first.focus(); first.select?.(); } else go.focus();
  });
}

function fileList(start, accept) {
  let files = [...start];
  const list = el("ol"), box = el("div.filelist", {}, list);
  const draw = () => {
    list.replaceChildren(...files.map((f, n) => el("li", {
      draggable: true,
      ondragstart: (e) => { e.dataTransfer.setData("text/quire-file", n); },
      ondragover: (e) => e.preventDefault(),
      ondrop: (e) => { const a = e.dataTransfer.getData("text/quire-file"); if (a === "") return; e.preventDefault(); e.stopPropagation(); files.splice(n, 0, files.splice(+a, 1)[0]); draw(); },
    }, el("span", {}, f.name), iconButton("up", "Move up", () => { if (n) { [files[n - 1], files[n]] = [files[n], files[n - 1]]; draw(); } }), iconButton("close", "Remove", () => { files.splice(n, 1); draw(); }))));
    if (!files.length) list.append(el("li.empty", {}, "Add files, or drop them here."));
  };
  box.ondragover = (e) => e.preventDefault();
  box.ondrop = async (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); files.push(...await Promise.all([...e.dataTransfer.files].map((f) => readFile(f)))); draw(); };
  box.append(el("div", {}, button("Add files…", async () => { files.push(...await pick(accept, true)); draw(); }), el("small", {}, "Drag to change the order")));
  box.files = () => files;
  draw();
  return box;
}

// ---------------------------------------------------------------- pictures made in the browser
export const toPng = (canvas) => new Promise((r) => canvas.toBlob(async (b) => r(new Uint8Array(await b.arrayBuffer())), "image/png"));
export async function picture(data) {
  try { return await createImageBitmap(new Blob([data])); } catch { throw new Error("That picture could not be read. Try a PNG or JPEG."); }
}
export const sheet = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.ceil(w), height: Math.ceil(h) });

export function stampCanvas(text, color, sub = "") {
  const big = "700 120px Segoe UI, system-ui, sans-serif", small = "600 44px Segoe UI, system-ui, sans-serif";
  let g = sheet(9, 9).getContext("2d");
  g.font = big; let w = g.measureText(text).width; g.font = small; w = Math.max(w, g.measureText(sub).width) + 120;
  const h = 210 + (sub ? 56 : 0), c = sheet(w, h);
  g = c.getContext("2d");
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 9; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 26); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.roundRect(22, 22, w - 44, h - 44, 16); g.stroke();
  g.textAlign = "center"; g.textBaseline = "middle";
  g.font = big; g.fillText(text, w / 2, 108);
  g.font = small; g.fillText(sub, w / 2, 204);
  return c;
}
export function markCanvas(kind, color = "#14231d") {
  const c = sheet(160, 160), g = c.getContext("2d");
  g.strokeStyle = color; g.lineWidth = 20; g.lineCap = g.lineJoin = "round"; g.beginPath();
  if (kind === "check") { g.moveTo(24, 88); g.lineTo(64, 128); g.lineTo(138, 34); } else { g.moveTo(28, 28); g.lineTo(132, 132); g.moveTo(132, 28); g.lineTo(28, 132); }
  g.stroke();
  return c;
}
export function textCanvas(text, font, color) {
  let g = sheet(9, 9).getContext("2d");
  g.font = font;
  const m = g.measureText(text), size = parseFloat(font.match(/([\d.]+)px/)[1]);
  const c = sheet(m.width + size * .5, size * 1.6);
  g = c.getContext("2d");
  g.font = font; g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, size * .25, size * .85);
  return trim(c);
}
/** Cuts away the empty margin. */
export function trim(c) {
  const { width: w, height: h } = c, d = c.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  const o = sheet(x1 - x0 + 9, y1 - y0 + 9);
  o.getContext("2d").drawImage(c, x0 - 4, y0 - 4, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}
