"use strict";
// publish.py supplies only the files in the verified Pages artifact.
const base = self.registration.scope;
const prefix = "armies-shell:" + base + ":";
const release = "__VERSION__";
const cacheName = prefix + release;
const paths = new Set(__FILES__.map(path => new URL(path, base).href));
const home = new URL("index.html", base).href;
const launcher = new URL("campaign.html", base).href;
const asset = path => path + "?v=" + release;

self.addEventListener("install", event => {
  // Leave the last complete version active if even one new file fails.
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...paths].map(path => new Request(asset(path), {cache:"reload"})));
    // An existing game may stay open for days. Activate the complete shell
    // immediately without navigating, refreshing or closing any active tab.
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (!url.href.startsWith(base)) return;
  url.search = "";url.hash = "";
  const key = url.href === base ? home : url.href;
  if (!paths.has(key)) return;
  event.respondWith((async () => {
    // This entry always checks for a newer release. Never forward an invite
    // fragment or user-supplied parameters when fetching the fresh launcher.
    if (key === launcher && event.request.mode === "navigate" && self.navigator.onLine) {
      try {
        const reply = await fetch(launcher, {cache:"no-store", redirect:"error", referrerPolicy:"no-referrer"});
        if (reply.ok) return reply;
      } catch {}
    }
    const cache = await caches.open(cacheName);
    return await cache.match(asset(key)) || fetch(event.request);
  })());
});

self.addEventListener("message", event => {
  if (!event.ports.length) return;
  if (event.data === "app-release") {
    event.ports[0].postMessage(release);
    return;
  }
  if (event.data !== "check-shell") return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const files = new Set((await cache.keys()).map(req => req.url));
    event.ports[0].postMessage([...paths].every(path => files.has(asset(path))));
  })());
});
