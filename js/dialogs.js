// The signature maker and the slide show.
import { button, colour, el, icon, pick, picture, sheet, textCanvas, toast, trim } from "./ui.js";
import { call } from "./engine.js";
import * as store from "./store.js";

const HANDS = [["Caveat", "Caveat.ttf"], ["Dancing Script", "DancingScript.ttf"], ["Homemade Apple", "HomemadeApple.ttf"]];
let hands;
const loadHands = () => (hands ??= Promise.all(HANDS.map(async ([n, f]) => { const x = new FontFace(n, `url(${new URL("../vendor/fonts/hand/" + f, import.meta.url).href})`); document.fonts.add(await x.load()); })));

/** Slow strokes are thicker than fast ones, like a real pen. */
function draw(g, strokes, color) {
  g.strokeStyle = g.fillStyle = color; g.lineCap = g.lineJoin = "round";
  for (const s of strokes) {
    if (s.length === 1) { g.beginPath(); g.arc(s[0][0], s[0][1], 1.7, 0, 7); g.fill(); continue; }
    let w = 2.6;
    for (let n = 1; n < s.length; n++) {
      const a = s[n - 1], b = s[n], p = s[n - 2], v = (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])) / Math.max(.004, (b[2] - a[2]) / 1000);
      w += (Math.max(1.3, 3.6 - v / 900) - w) * .3;
      g.beginPath(); g.lineWidth = w;
      if (p) g.moveTo((p[0] + a[0]) / 2, (p[1] + a[1]) / 2); else g.moveTo(a[0], a[1]);
      g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.stroke();
    }
  }
}

/** Takes the paper out of a photographed signature. */
async function lift(data) {
  const b = await picture(data), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = sheet(b.width * k, b.height * k), g = c.getContext("2d");
  g.drawImage(b, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, hist = new Array(256).fill(0);
  let solid = true;
  for (let n = 0; n < d.length; n += 4) { hist[Math.round(.299 * d[n] + .587 * d[n + 1] + .114 * d[n + 2])]++; if (d[n + 3] < 250) solid = false; }
  if (solid) {
    let paper = 255, seen = 0;
    for (; paper > 0; paper--) { seen += hist[paper]; if (seen > c.width * c.height / 2) break; }
    const hi = paper - 25, lo = Math.max(0, paper - 95);
    for (let n = 0; n < d.length; n += 4) { const l = .299 * d[n] + .587 * d[n + 1] + .114 * d[n + 2]; d[n + 3] = l >= hi ? 0 : l <= lo ? 255 : 255 * (hi - l) / (hi - lo); }
    g.putImageData(im, 0, 0);
  }
  return trim(c);
}

/** Pick a saved signature, or draw, type or import a new one. Resolves to a canvas. */
export async function signature() {
  const saved = (await store.all("signs")).sort((a, b) => b.when - a.when);
  return new Promise((done) => {
    let tab, ink = "#14231d", strokes = [], face = 0, photo = null, chosen = saved[0], result = null;
    const body = el("div.signbody"), why = el("p.problem", { role: "alert" }), tabs = el("div.segments", { role: "tablist" });
    const pad = el("canvas.pad", { "aria-label": "Draw your signature here" });
    const pen = colour(ink, (c) => { ink = c; show(tab); }, false, "Ink");
    const paintPad = () => { const r = pad.getBoundingClientRect(), k = 2; pad.width = r.width * k; pad.height = r.height * k; const g = pad.getContext("2d"); g.scale(k, k); g.strokeStyle = "#c9d4ce"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(30, r.height * .72); g.lineTo(r.width - 30, r.height * .72); g.stroke(); draw(g, strokes, ink); };
    const at = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, e.timeStamp]; };
    pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); strokes.push([at(e)]); paintPad(); };
    pad.onpointermove = (e) => { if (e.buttons) { for (const q of e.getCoalescedEvents?.() ?? [e]) strokes.at(-1)?.push(at(q)); paintPad(); } };
    const name = el("input", { type: "text", placeholder: "Type your name", "aria-label": "Your name" }), faces = el("div.faces");
    const typed = () => { faces.replaceChildren(...(name.value.trim() ? HANDS.map(([f], n) => { const c = textCanvas(name.value.trim(), `150px "${f}"`, ink); c && (c.alt = f); return c && el("button" + (n === face ? ".on" : ""), { type: "button", "aria-label": f, onclick: () => { face = n; typed(); } }, c); }) : []).filter(Boolean)); };
    name.oninput = typed;
    const left = button("", () => { if (tab === "saved") { store.drop("signs", chosen?.key); saved.splice(saved.indexOf(chosen), 1); chosen = saved[0]; show(chosen ? "saved" : "draw"); } else { strokes = []; paintPad(); } });
    const show = (t) => {
      tab = t; why.textContent = "";
      [...tabs.children].forEach((b) => { b.classList.toggle("on", b.dataset.t === t); b.setAttribute("aria-selected", b.dataset.t === t); });
      pen.hidden = !["draw", "type"].includes(t); left.hidden = !["saved", "draw"].includes(t); left.textContent = t === "saved" ? "Delete" : "Clear";
      if (t === "saved") body.replaceChildren(saved.length ? el("div.faces", {}, saved.map((s) => el("button" + (s === chosen ? ".on" : ""), { type: "button", "aria-label": "Saved signature", onclick: () => { chosen = s; show("saved"); }, ondblclick: use }, el("img", { src: s.png, alt: "" })))) : el("p.none", {}, "Signatures you make are kept here, in this browser."));
      else if (t === "draw") { body.replaceChildren(pad); requestAnimationFrame(paintPad); }
      else if (t === "type") { body.replaceChildren(name, faces); loadHands().then(typed); name.focus(); }
      else body.replaceChildren(el("div.photo", {}, photo ?? el("p.none", {}, "Choose a photo or scan of your signature on white paper. The paper is removed."), button("Choose picture…", async () => { const [f] = await pick("image/*"); if (!f) return; try { photo = await lift(f.data); if (!photo) throw new Error("No signature could be found in that picture. Try one with darker ink."); show("photo"); } catch (e) { why.textContent = e.message; } })));
    };
    for (const [t, l] of [["saved", "Saved"], ["draw", "Draw"], ["type", "Type"], ["photo", "From a picture"]]) { const b = button(l, () => show(t)); b.dataset.t = t; b.setAttribute("role", "tab"); tabs.append(b); }
    async function use() {
      let c = null;
      if (tab === "saved" && chosen) { const b = await createImageBitmap(await (await fetch(chosen.png)).blob()); c = sheet(b.width, b.height); c.getContext("2d").drawImage(b, 0, 0); }
      else if (tab === "draw" && strokes.length) { const r = pad.getBoundingClientRect(), big = sheet(r.width * 4, r.height * 4), g = big.getContext("2d"); g.scale(4, 4); draw(g, strokes, ink); c = trim(big); }
      else if (tab === "type") c = faces.children[face]?.firstChild ?? null;
      else if (tab === "photo") c = photo;
      if (!c) { why.textContent = { saved: "Choose a signature, or make a new one.", draw: "Draw your signature first.", type: "Type your name first.", photo: "Choose a picture first." }[tab]; return; }
      if (tab !== "saved") await store.put("signs", String(Date.now()), { png: c.toDataURL("image/png"), when: Date.now() });
      result = c; d.close();
    }
    const d = el("dialog", { style: { width: "min(580px, 94vw)" } }, el("form", { method: "dialog", onsubmit: (e) => { e.preventDefault(); use(); } }, el("h2", {}, "Your signature"), el("div.signtabs", {}, tabs, pen), body, why, el("div.buttons", {}, left, button("Cancel", () => d.close()), el("button.main", { type: "submit" }, "Place on page"))));
    d.onclose = () => { d.remove(); done(result); };
    document.body.append(d); d.showModal(); show(chosen ? "saved" : "draw");
  });
}

/** Full-screen pages. Arrows, space, click and wheel move; Esc leaves. */
export async function present(view) {
  const c = el("canvas"), box = el("div.present", { tabIndex: 0, "aria-label": "Presentation" }, c, el("button.ib", { type: "button", title: "Leave", "aria-label": "Leave", onclick: (e) => { e.stopPropagation(); leave(); } }, icon("close"))), count = view.canvas.pages.length;
  let i = view.canvas.cur, turn = 0, last = 0;
  const show = async () => {
    const me = ++turn, [w, h] = view.canvas.pages[i], k = Math.min(innerWidth / w, innerHeight / h), r = await call("render", { doc: view.id, i, s: k * Math.min(2, devicePixelRatio || 1) }, true);
    if (me !== turn) return;
    const px = new Uint8ClampedArray(r.w * r.h * 4);
    for (let a = 0, b = 0; a < px.length; a += 4, b += 3) { px[a] = r.blob[b]; px[a + 1] = r.blob[b + 1]; px[a + 2] = r.blob[b + 2]; px[a + 3] = 255; }
    c.width = r.w; c.height = r.h; c.style.width = w * k + "px"; c.style.height = h * k + "px";
    c.getContext("2d").putImageData(new ImageData(px, r.w, r.h), 0, 0); c.dataset.page = i + 1;
  };
  const go = (d) => { const n = Math.min(count - 1, Math.max(0, i + d)); if (n !== i) { i = n; show(); } };
  const leave = () => { if (!box.isConnected) return; box.remove(); removeEventListener("resize", show); if (document.fullscreenElement) document.exitFullscreen(); view.canvas.go(i); view.canvas.root.focus(); };
  box.onkeydown = (e) => {
    if (e.key === "Escape") leave();
    else if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) go(1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) go(-1);
    else if (e.key === "Home") go(-count); else if (e.key === "End") go(count); else return;
    e.preventDefault(); e.stopPropagation();
  };
  box.onclick = (e) => go(e.clientX < innerWidth * .25 ? -1 : 1);
  box.oncontextmenu = (e) => { e.preventDefault(); go(-1); };
  box.onwheel = (e) => { if (e.timeStamp - last > 250) { last = e.timeStamp; go(Math.sign(e.deltaY)); } };
  document.body.append(box); box.focus();
  await box.requestFullscreen?.().catch(() => {});
  document.addEventListener("fullscreenchange", function f() { if (!document.fullscreenElement) { document.removeEventListener("fullscreenchange", f); leave(); } });
  addEventListener("resize", show);
  await show();
}
void toast;
