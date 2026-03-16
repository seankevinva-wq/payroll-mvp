// Payroll PWA Service Worker
// Handles: offline caching, Background Sync for clock entries

const CACHE_NAME = "payroll-v1";
const SYNC_TAG = "clock-sync";
const OFFLINE_URLS = ["/worker", "/"];

// ── Install ──────────────────────────────────────────────────────────────────

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(OFFLINE_URLS).catch(() => {
        // Non-fatal — cache what we can
      });
    })
  );
});

// ── Activate ─────────────────────────────────────────────────────────────────

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

// ── Background Sync ──────────────────────────────────────────────────────────

self.addEventListener("sync", (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(syncPendingEntries());
  }
});

async function syncPendingEntries() {
  let db;
  try {
    db = await openPayrollDB();
  } catch {
    return;
  }

  const tx = db.transaction("clock-queue", "readwrite");
  const store = tx.objectStore("clock-queue");
  const entries = await idbGetAll(store);

  for (const entry of entries) {
    if (!entry.pendingSync) continue;
    try {
      const res = await fetch("/api/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
      if (res.ok) {
        await idbPut(store, { ...entry, pendingSync: false });
      }
    } catch {
      // Leave in queue — sync will retry
    }
  }

  await tx.done;
  db.close();
}

// ── Fetch strategy ───────────────────────────────────────────────────────────

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Let the browser handle navigation requests normally so auth redirects work
  if (event.request.mode === "navigate") {
    return;
  }

  // Pass API requests through — offline queue handles failures client-side
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(JSON.stringify({ error: "offline" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        })
      )
    );
    return;
  }

  // Cache-first with network fallback for static assets
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((res) => {
          if (res.status === 200 && event.request.method === "GET") {
            const clone = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
    )
  );
});

// ── IndexedDB helpers (no external libs in SW) ───────────────────────────────

function openPayrollDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("payroll-offline", 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("clock-queue")) {
        db.createObjectStore("clock-queue", { keyPath: "id" });
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}

function idbGetAll(store) {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
}

function idbPut(store, value) {
  return new Promise((resolve, reject) => {
    const req = store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = (e) => reject(e.target.error);
  });
}
