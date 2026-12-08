import { getMeta, META, setMeta, wipeLocal } from "@/lib/garage/db/dexie";
import { pullChanges } from "@/lib/garage/sync/pull";
import { pushOutbox, uploadPendingFiles } from "@/lib/garage/sync/push";
import type { SyncTransport } from "@/lib/garage/sync/transport";

export type SyncState = "idle" | "syncing" | "error" | "offline";

type Listener = (s: SyncState) => void;
const listeners = new Set<Listener>();
let state: SyncState = "idle";
let transport: SyncTransport | null = null;
let running: Promise<void> | null = null;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export const DEBOUNCE_MS = 5_000;

function setState(s: SyncState) {
  state = s;
  listeners.forEach((l) => l(s));
}

export function getSyncState(): SyncState {
  return state;
}

export function onSyncState(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function configureSync(t: SyncTransport | null) {
  transport = t;
}

/** Bind local data to a user. A different user on the same device starts from a clean slate. */
export async function bindUser(userId: string): Promise<void> {
  const current = await getMeta<string | null>(META.userId, null);
  if (current && current !== userId) await wipeLocal();
  if (current !== userId) await setMeta(META.userId, userId);
}

/** Push then pull. Concurrent calls coalesce into one follow-up run. */
export function syncNow(): Promise<void> {
  if (!transport) return Promise.resolve();
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setState("offline");
    return Promise.resolve();
  }
  if (running) {
    rerun = true;
    return running;
  }
  const t = transport;
  running = (async () => {
    setState("syncing");
    try {
      do {
        rerun = false;
        await uploadPendingFiles(t);
        await pushOutbox(t);
        await pullChanges(t);
      } while (rerun);
      await setMeta(META.lastSyncAt, new Date().toISOString());
      setState("idle");
    } catch (err) {
      console.warn("[garage] sync failed", err);
      setState(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error");
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Debounced sync after local writes (SPEC F10: 5 s). */
export function scheduleSync(delay = DEBOUNCE_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, delay);
}
