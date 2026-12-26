// Keeps Quire working without a connection. The big engine files never change under the same VENDOR name,
// so they come from the cache; the app's own files are fetched fresh when there is a connection.
const VENDOR = "quire-vendor-4de63e35d6", APP = "quire-app";
const OWN = ["./", "css/style.css", "manifest.webmanifest", "py/quire.zip", "img/icon.svg", "img/icon-192.png",
  ...["app", "canvas", "dialogs", "engine", "icons", "panels", "store", "ui", "worker"].map((f) => `js/${f}.js`)];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(APP).then((c) => c.addAll(OWN.map((u) => new Request(u, { cache: "reload" })))));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("quire-vendor") && k !== VENDOR) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), here = new URL("./", self.location).pathname;
  if (e.request.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(here)) return;
  const vendor = u.pathname.startsWith(here + "vendor/");
  e.respondWith((async () => {
    const c = await caches.open(vendor ? VENDOR : APP), key = u.origin + u.pathname;
    if (vendor) { const hit = await c.match(key); if (hit) return hit; }
    try {
      const r = await (vendor || e.request.mode === "navigate" ? fetch(e.request) : fetch(e.request, { cache: "no-cache" }));
      if (r.status === 200) { const copy = r.clone(); e.waitUntil(c.put(key, copy).catch(() => {})); }
      return r;
    } catch (x) {
      const hit = (await c.match(key)) ?? (e.request.mode === "navigate" ? await c.match(u.origin + here) : null);
      if (hit) return hit;
      throw x;
    }
  })());
});
