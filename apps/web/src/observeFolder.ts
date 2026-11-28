import type {FolderEntry} from "./folder";
import type {Directory} from "./storage";

export interface FolderSelection {
  id: string;
  name: string;
  entries: FolderEntry[];
  handle?: Directory;
  diskPath?: string;
  watchUrl?: string;
  issues?: string[];
}
export type ReadFolder = (signal: AbortSignal) => Promise<FolderSelection | undefined>;

function fingerprint(folder: FolderSelection) {
  const files = folder.entries.map(e => [e.path, e.size, e.modified] as const)
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return JSON.stringify([folder.id, folder.watchUrl, files, folder.issues?.slice().sort()]);
}

export function observeFolder(initial: FolderSelection | undefined, read: ReadFolder, signal: AbortSignal,
  publish: (folder: FolderSelection, first: boolean) => Promise<void>, reportError: (error: unknown) => void) {
  let events: EventSource | undefined;
  let lastFingerprint: string | undefined;
  let lastRead = 0;
  let running = false;
  let queued = false;

  function connect(url?: string) {
    if (!url || typeof EventSource === "undefined") return;
    if (events?.url === new URL(url, location.href).href && events.readyState !== EventSource.CLOSED) return;
    events?.close();
    events = new EventSource(url);
    events.onmessage = refresh;
  }

  // A burst of filesystem events during probing needs just one more up-to-date scan.
  async function scan(first = false) {
    if (signal.aborted) return;
    if (running) { queued = true; return; }
    running = true;
    try {
      do {
        queued = false;
        const folder = first ? initial : await read(signal);
        initial = undefined;
        if (signal.aborted) return;
        if (folder) {
          connect(folder.watchUrl);
          const next = fingerprint(folder);
          if (next !== lastFingerprint) {
            await publish(folder, first);
            lastFingerprint = next;
          }
        }
        first = false;
        lastRead = Date.now();
      } while (queued && !signal.aborted);
    } catch (error) {
      lastRead = 0;
      if (!signal.aborted && first) reportError(error);
    } finally { running = false; }
  }
  function refresh() { void scan(); }
  function visible() { if (document.visibilityState === "visible") refresh(); }
  const timer = setInterval(() => {
    // Directory handles and disconnected event streams use polling. An occasional
    // reconciliation also covers missed OS events on mounted drives.
    if (!events || events.readyState !== EventSource.OPEN || Date.now() - lastRead >= 60_000) refresh();
  }, 5000);
  document.addEventListener("visibilitychange", visible);
  signal.addEventListener("abort", () => {
    events?.close();
    clearInterval(timer);
    document.removeEventListener("visibilitychange", visible);
  }, {once: true});
  return scan(true);
}
