const V = "29e7c83cc2", ARQ = ["./", "app.js", "hg-400.woff2", "hg-500.woff2", "hg-600.woff2", "hg-700.woff2", "icone-180.png", "icone-192.png", "icone-512.png", "jspdf.js", "juncao.js", "local.js", "logo.png", "manifest.webmanifest", "materiais.js", "nuvem.js", "planilha.json", "relatorio.js", "xlsx.js"];
self.addEventListener("install", e => e.waitUntil(caches.open("ssv-" + V).then(c => c.addAll(ARQ.map(a => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("ssv-") && k !== "ssv-" + V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open("ssv-" + V).then(async c => (await c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
