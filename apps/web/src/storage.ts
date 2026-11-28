import type {Catalog} from "./catalog";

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

export async function storeLibrary(record: LibraryRecord) {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("libraries", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
    tx.objectStore("libraries").put(record, record.catalog.id);
  });
}

export function preference(key: string): string | null {
  try { return localStorage.getItem("rabbit-ears." + key); } catch { return null; }
}

export function savePreference(key: string, value: string) {
  try { localStorage.setItem("rabbit-ears." + key, value); } catch { /* A session can run without storage. */ }
}
