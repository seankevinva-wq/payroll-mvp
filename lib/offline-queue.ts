import { openDB } from "idb";
import type { ClockEntry } from "./types";

const DB_NAME = "payroll-offline";
const STORE = "clock-queue";
const SYNC_TAG = "clock-sync";

async function getDB() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    },
  });
}

/** Write (or overwrite) an entry in the local IndexedDB queue */
export async function queueEntry(entry: ClockEntry): Promise<void> {
  const db = await getDB();
  await db.put(STORE, entry);
}

/** Patch specific fields of a queued entry */
export async function updateQueuedEntry(
  id: string,
  update: Partial<ClockEntry>
): Promise<void> {
  const db = await getDB();
  const existing = await db.get(STORE, id);
  if (existing) {
    await db.put(STORE, { ...existing, ...update });
  }
}

/** Retrieve one entry by id */
export async function getQueuedEntry(
  id: string
): Promise<ClockEntry | undefined> {
  const db = await getDB();
  return db.get(STORE, id);
}

/** Retrieve all entries from the queue */
export async function getQueuedEntries(): Promise<ClockEntry[]> {
  const db = await getDB();
  return db.getAll(STORE);
}

/** Remove an entry from the queue after successful sync */
export async function removeFromQueue(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE, id);
}

/** Flush all pendingSync entries to the server */
export async function flushQueue(): Promise<void> {
  const db = await getDB();
  const all: ClockEntry[] = await db.getAll(STORE);
  const pending = all.filter((e) => e.pendingSync);

  for (const entry of pending) {
    try {
      const res = await fetch("/api/clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
      if (res.ok) {
        await db.put(STORE, { ...entry, pendingSync: false });
      }
    } catch {
      // Network error — leave in queue for next attempt
    }
  }
}

/** Register a Background Sync tag (Chrome/Android) */
export async function registerBackgroundSync(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    // @ts-expect-error — Background Sync API not yet in TS lib
    if (registration.sync) {
      // @ts-expect-error
      await registration.sync.register(SYNC_TAG);
    }
  } catch {
    // Not supported on this platform
  }
}
