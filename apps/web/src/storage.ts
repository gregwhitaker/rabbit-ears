import {breakIntervals, type BreakInterval} from "@rabbit-ears/schedule";
import type {AllChannelInterval, Catalog} from "./catalog";

export type Directory = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemFileHandle | Directory>;
  queryPermission(options: {mode: "read"}): Promise<PermissionState>;
  requestPermission(options: {mode: "read"}): Promise<PermissionState>;
};

export interface LibraryRecord {
  catalog: Catalog;
  handle?: Directory;
  diskPath?: string;
}

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("rabbit-ears-local", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("libraries");
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
    request.onerror = () => { database = undefined; reject(request.error); };
  });
  return database;
}

export async function readLibrary(id: string): Promise<LibraryRecord | undefined> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const read = db.transaction("libraries").objectStore("libraries").get(id);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
    });
  } catch { return undefined; }
}

export async function readFolderIds(): Promise<string[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const read = db.transaction("libraries").objectStore("libraries").getAllKeys();
      read.onsuccess = () => resolve(read.result.filter((id): id is string =>
        typeof id === "string" && (id.startsWith("disk/") || id.startsWith("folder/"))));
      read.onerror = () => reject(read.error);
    });
  } catch { return []; }
}

export async function storeLibrary(record: LibraryRecord) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("libraries", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    tx.objectStore("libraries").put(record, record.catalog.id);
  });
}

// Read and write in the same transaction so imports and refreshes from different
// tabs cannot overwrite another station or claim the same dial number.
export async function editLibraryCatalog(id: string, edit: (current?: Catalog) => Catalog): Promise<Catalog> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("libraries", "readwrite");
    const store = tx.objectStore("libraries");
    const read = store.get(id);
    let result: Catalog;
    read.onsuccess = () => {
      try {
        result = edit(read.result?.catalog);
        store.put({catalog: result}, id);
      } catch (error) { tx.abort(); reject(error); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

export function preference(key: string): string | null {
  try { return localStorage.getItem("rabbit-ears." + key); } catch { return null; }
}

export function savePreference(key: string, value: string) {
  try { localStorage.setItem("rabbit-ears." + key, value); } catch { /* A session can run without storage. */ }
}

const intervalKey = "all-channel-interval";

export function readAllChannelInterval(): AllChannelInterval | undefined {
  try {
    const saved = JSON.parse(preference(intervalKey) ?? "null");
    if (saved && typeof saved.id === "string" && Number.isFinite(saved.appliedAtMs) && breakIntervals.includes(saved.interval)) {
      return saved;
    }
  } catch { /* Ignore an unreadable preference. */ }
}

export function saveAllChannelInterval(interval: BreakInterval): AllChannelInterval {
  const setting = {id: crypto.randomUUID(), appliedAtMs: Date.now(), interval};
  savePreference(intervalKey, JSON.stringify(setting));
  return setting;
}
