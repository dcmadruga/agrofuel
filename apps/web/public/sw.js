// Service worker do AgroFuel (modo conectado): guarda os arquivos do app para ele abrir sem internet.
// Não guarda respostas da API: os dados offline ficam no IndexedDB, controlados pelo app.
// Não existe nenhum comando para bombas ou equipamentos aqui.
const CACHE = "agrofuel-app-v2";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "./index.html", "./manifest.webmanifest", "./icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // outros domínios passam direto
  if (url.pathname.includes("/api/")) return; // API no mesmo endereço (produção): nunca vai para o cache
  // Arquivos com hash no nome nunca mudam: cache primeiro.
  if (url.pathname.includes("/_next/static/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  // Páginas e demais arquivos: rede primeiro, cópia guardada se estiver sem internet.
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html"))));
});
