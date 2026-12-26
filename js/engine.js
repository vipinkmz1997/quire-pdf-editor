// Talks to the workers. Everything here returns a promise.
const url = new URL("./worker.js", import.meta.url);

class Link {
  constructor(onNote) {
    this.n = 0;
    this.wait = new Map();
    this.w = new Worker(url, { type: "module" });
    this.w.onmessage = ({ data: m }) => {
      if (m.id === undefined) return onNote?.(m);
      const p = this.wait.get(m.id);
      this.wait.delete(m.id);
      p?.(m);
    };
    this.w.onerror = (e) => {
      for (const p of this.wait.values()) p({ error: e.message || "The PDF engine could not start in this browser. Try the latest Edge, Chrome, Firefox or Safari." });
      this.wait.clear();
    };
  }
  send(name, args, blobs = [], move = []) {
    return new Promise((done) => {
      const id = ++this.n;
      this.wait.set(id, done);
      this.w.postMessage({ id, name, args, blobs }, move);
    });
  }
}

/** Takes byte blocks out of the arguments and puts them back in the answer. */
function pack(v, blobs) {
  if (v instanceof ArrayBuffer) v = new Uint8Array(v);
  if (v instanceof Uint8Array) return blobs.push(v), { $blob: blobs.length - 1 };
  if (Array.isArray(v)) return v.map((x) => pack(x, blobs));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x, blobs)]));
  return v;
}
function unpack(v, blobs) {
  if (Array.isArray(v)) return v.map((x) => unpack(x, blobs));
  if (v && typeof v === "object") return "$blob" in v ? blobs[v.$blob] : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, blobs)]));
  return v;
}

export class Failure extends Error {}

let main;
const notes = new Set();
export const onNote = (fn) => notes.add(fn);
export const start = () => (main ??= new Link((m) => (m.job ? sharedStep?.(m.job) : notes.forEach((f) => f(m.note)))));
// Phones do not have the memory for a second engine: there the first one does the slow work as well, and the page waits for it.
const phone = matchMedia("(pointer: coarse)").matches;
let sharedStep;

/** Calls the engine. For a document, pass {doc: id}; onState hears about every change to it. */
export let onState = null;
export const listen = (fn) => (onState = fn);
export async function call(name, args = {}, raw = false) {
  const blobs = [];
  const m = await start().send(name, pack(args, blobs), blobs);
  if (m.state && args.doc !== undefined) onState?.(args.doc, m.state);
  if (m.gone) throw Object.assign(new Failure("That PDF was closed."), { gone: true });
  if (m.locked) return { needsPassword: true };
  if (m.error) { console.warn(m.trace); throw new Failure(m.error); }
  return raw ? { ...m.result, blob: m.blobs[0] } : unpack(m.result, m.blobs);
}
export const loadFonts = () => start().send("$fonts", {}).then((m) => { if (m.error) throw new Failure(m.error); return m.result; });

let helper, rest, busy = 0;
const letGo = () => { clearTimeout(rest); helper?.w.terminate(); helper = null; };
/** A second engine takes about as much memory as the first, so it goes when it has had nothing to do for a while. */
const idle = (ms = 40000) => { clearTimeout(rest); if (!busy) rest = setTimeout(letGo, ms); };
addEventListener("pagehide", (e) => { letGo(); reader?.terminate(); if (!e.persisted) main?.w.terminate(); });
/** Slow work in its own worker. Returns {done, stop}. */
export function job(name, args, files, progress) {
  let stopped = false, end;
  if (phone) {
    sharedStep = progress;
    const done = start().send("$job", { name, args, files: files.map((f) => f.name) }, files.map((f) => f.data)).then((m) => {
      sharedStep = null;
      if (stopped) return null;
      if (m.error) { console.warn(m.trace); throw new Failure(m.error); }
      return m;
    });
    return { done: Promise.race([done, new Promise((r) => (end = r))]), stop() { stopped = true; end(null); } };
  }
  clearTimeout(rest); busy++;
  helper ??= new Link((m) => m.job && helper.progress?.(m.job));
  const me = helper;
  me.progress = progress;
  const done = Promise.race([
    me.send("$job", { name, args, files: files.map((f) => f.name) }, files.map((f) => f.data)),
    new Promise((r) => (end = r)),
  ]).finally(() => { busy--; idle(); }).then((m) => {
    if (stopped) return null;
    if (m.error) { console.warn(m.trace); throw new Failure(m.error); }
    return m;
  });
  return { done, stop() { stopped = true; me.w.terminate(); if (helper === me) helper = null; end({}); } };
}

/** Text recognition. pages: async (n) => {w, h, blob}; returns [[word, x, y, w, h]] in picture pixels. */
let reader, readerLang;
export async function recognise(lang, picture) {
  const { createWorker } = (await import("../vendor/ocr/tesseract.esm.min.js")).default ?? (await import("../vendor/ocr/tesseract.esm.min.js"));
  if (readerLang !== lang) {
    await reader?.terminate();
    const v = (p) => new URL("../vendor/ocr" + p, import.meta.url).href;
    reader = await createWorker(lang.split("+"), 1, { workerPath: v("/worker.min.js"), corePath: v(""), langPath: v(""), workerBlobURL: false, gzip: true });
    readerLang = lang;
  }
  const { data } = await reader.recognize(picture, {}, { blocks: true, text: false });
  const out = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words)
    if (w.text.trim() && w.confidence > 20) out.push([w.text, w.bbox.x0, l.bbox.y0, w.bbox.x1 - w.bbox.x0, l.bbox.y1 - l.bbox.y0]);
  return out;
}
export async function stopReading() { await reader?.terminate(); reader = readerLang = null; }
