// Runs Quire's Python engine off the page's own thread. One copy serves the open documents;
// a second copy is started for slow conversions, so that those can be stopped.
import { loadPyodide } from "../vendor/pyodide/pyodide.mjs";

const at = (p) => new URL("../" + p, import.meta.url).href;
let py, docs, job, extras = {}, fontsLoaded;

const bytes = async (p) => {
  const r = await fetch(at(p));
  if (!r.ok) throw new Error(`${p.split("/").pop()} could not be loaded. Check your connection and reload the page.`);
  return r.arrayBuffer();
};

async function start(say) {
  say("Starting the engine");
  py = await loadPyodide({ indexURL: at("vendor/pyodide/"), env: { HOME: "/home/pyodide", TZ: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } });
  say("Loading the PDF engine");
  const [, own] = await Promise.all([
    py.loadPackage(["pymupdf", "pillow", "fonttools"], { messageCallback() {}, errorCallback(m) { console.warn(m); } }),
    bytes("py/quire.zip"),
  ]);
  py.unpackArchive(own, "zip", { extractDir: "/quire" });
  py.runPython("import sys; sys.path.insert(0, '/quire')\nfrom quire import web\ndocs = web.Docs()");
  docs = py.globals.get("docs");
  job = py.runPython("web.run_job");
}

function fonts() {
  return (fontsLoaded ??= (async () => {
    const list = JSON.parse(new TextDecoder().decode(await bytes("vendor/fonts/fonts.json")));
    py.FS.mkdirTree("/fonts");
    await Promise.all(Object.values(list).flatMap((f) => Object.values(f)).map(async (n) => py.FS.writeFile("/fonts/" + n, new Uint8Array(await bytes("vendor/fonts/" + n)))));
    py.FS.writeFile("/fonts/fonts.json", JSON.stringify(list));
    return list;
  })());
}

const extra = async (name, packages) => {
  if (packages.length) await py.loadPackage(packages, { messageCallback() {} });
  await (extras[name] ??= unzip(name));
};
const unzip = async (name) => {
  py.unpackArchive(await bytes(`vendor/python/${name}.zip`), "zip", { extractDir: "/quire" });
  py.runPython("import importlib; importlib.invalidate_caches()");
};

const NEEDS = {
  word: ["office", ["numpy", "lxml", "opencv-python"]], excel: ["office", ["lxml"]], powerpoint: ["office", ["lxml"]], text: ["office", []],
  sign: ["sign", ["cryptography", "lxml"]], verify: ["sign", ["cryptography", "lxml"]], identity: ["sign", ["cryptography"]],
};

function call(name, args, blobs) {
  const list = py.toPy(blobs ?? []);
  const r = docs.call(name, JSON.stringify(args), list);
  const [text, out] = r.toJs({ create_proxies: false });
  r.destroy(); list.destroy?.();
  return { ...JSON.parse(text), blobs: out };
}

let ready, queue = Promise.resolve();
onmessage = ({ data: m }) => {
  queue = queue.then(async () => {
    const reply = (o, move = []) => postMessage({ id: m.id, ...o }, move);
    try {
      ready ??= start((note) => postMessage({ note }));
      await ready;
      if (m.name === "$fonts") {
        await fonts();
        return reply(call("fonts_ready", {}));
      }
      if (m.name === "$job") {
        const need = m.args.name === "text" && m.args.args.fmt !== "md" ? null : NEEDS[m.args.name];
        if (need) { postMessage({ job: { state: "working", done: 0, total: 0, note: "Getting the converter ready" } }); await extra(...need); }
        await fonts(); py.runPython("web.fonts.system_fonts.cache_clear(); web.fonts.match_family.cache_clear()");
        const files = py.toPy(m.args.files.map((f, n) => [f, m.blobs[n]]));
        const r = job(m.args.name, JSON.stringify(m.args.args), files, (t) => postMessage({ job: JSON.parse(t) }));
        const [text, out] = r.toJs({ create_proxies: false });
        r.destroy(); files.destroy();
        return reply({ ...JSON.parse(text), files: out.map(([n, b]) => ({ name: n, data: b })) }, out.map(([, b]) => b.buffer));
      }
      const r = call(m.name, m.args, m.blobs);
      reply(r, r.blobs.map((b) => b.buffer));
    } catch (e) {
      const t = String(e.message ?? e);
      reply({ error: /memory/i.test(t) ? "The browser ran out of memory. Close other tabs or use a smaller file." : t.trim().split("\n").pop(), trace: t });
    }
  });
};
