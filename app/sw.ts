/// <reference lib="webworker" />
/**
 * Plan B Garage service worker (compiled by Serwist to /garage-sw.js, scope /garage).
 * - Precache: Next build assets (JS/CSS).
 * - Garage pages: network-first, cached by pathname so `?id=` variants work offline.
 * - /api/*: network-first. Static assets: cache-first.
 * - Web Push: show notification, focus/open the app on click.
 */
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, type PrecacheEntry, type SerwistGlobalConfig } from "serwist";
import { GARAGE_PAGES } from "@/lib/garage/pages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

const PAGES_CACHE = "garage-pages-v1";
const byPathname = {
  cacheKeyWillBeUsed: async ({ request }: { request: Request }) => {
    const u = new URL(request.url);
    return `${u.origin}${u.pathname}`;
  },
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ request, url }) => request.mode === "navigate" && url.pathname.startsWith("/garage"),
      handler: new NetworkFirst({ cacheName: PAGES_CACHE, networkTimeoutSeconds: 4, plugins: [byPathname] }),
    },
    {
      // RSC payloads are never cached; when offline the router falls back to a full navigation (served above).
      matcher: ({ request }) => request.headers.get("RSC") === "1",
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"),
      handler: new NetworkFirst({ cacheName: "garage-api", networkTimeoutSeconds: 6 }),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/_next/static/"),
      handler: new CacheFirst({ cacheName: "garage-static", plugins: [new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 })] }),
    },
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && (request.destination === "image" || request.destination === "font"),
      handler: new CacheFirst({ cacheName: "garage-assets", plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 })] }),
    },
  ],
});

// Warm every garage screen on install so the whole app works offline after the first visit.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(PAGES_CACHE).then((cache) =>
      Promise.all(
        GARAGE_PAGES.map((path) =>
          fetch(path, { credentials: "same-origin" })
            .then((res) => (res.ok ? cache.put(new URL(path, self.location.origin).href, res) : undefined))
            .catch(() => undefined)
        )
      )
    )
  );
});

self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; url?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Plan B Garage", {
      body: data.body ?? "",
      icon: "/garage/icon-192.png",
      badge: "/garage/icon-192.png",
      tag: "garage-daily",
      data: { url: data.url ?? "/garage" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data as { url?: string })?.url ?? "/garage", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const existing = wins.find((w) => new URL(w.url).pathname.startsWith("/garage"));
      if (existing) return existing.focus().then((w) => w.navigate(target));
      return self.clients.openWindow(target);
    })
  );
});

serwist.addEventListeners();
