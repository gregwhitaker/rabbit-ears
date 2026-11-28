import {useEffect, useRef, useState} from "react";
import type {BreakInterval} from "@rabbit-ears/schedule";
import {applyAllChannelInterval, buildCatalog, sampleCatalog, setBreakSettings, type BreakSettings, type Catalog} from "./catalog";
import {localFolderId, scanFolder, walkDirectory, type LocalMedia} from "./folder";
import {observeFolder, type FolderSelection, type ReadFolder} from "./observeFolder";
import {readDiskLibrary} from "./disk";
import {editLibraryCatalog, preference, readAllChannelInterval, readFolderIds, readLibrary, saveAllChannelInterval, savePreference, storeLibrary,
  type Directory, type LibraryRecord} from "./storage";

interface Source extends LibraryRecord {
  files: Map<string, LocalMedia>;
  connected: boolean;
  automatic?: boolean;
  folderId?: string;
}

function sampleStart() {
  const previous = Number(preference("sample-start"));
  if (previous > 0) return previous;
  const start = Date.now();
  savePreference("sample-start", String(start));
  return start;
}

type DirectoryPicker = (options: {id: string; mode: "read"}) => Promise<Directory>;
const picker = (window as Window & {showDirectoryPicker?: DirectoryPicker}).showDirectoryPicker;
const localViewer = import.meta.env.MODE !== "pages" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

export function useLibrary() {
  const [source, setSource] = useState<Source>(() => ({
    catalog: sampleCatalog(sampleStart(), undefined, readAllChannelInterval()), files: new Map(), connected: true
  }));
  const latest = useRef(source);
  const samples = useRef(source.catalog);
  const videoFolder = useRef<{id: string; record: LibraryRecord} | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const job = useRef<AbortController | null>(null);
  const following = useRef<AbortController | null>(null);
  const [error, setError] = useState("");
  const writes = useRef(Promise.resolve());

  function begin() {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setError("");
    return controller;
  }

  function commit(next: Source, persist = true, stored = next.catalog) {
    const id = next.automatic ? "default" : next.folderId ?? next.catalog.id;
    const record: LibraryRecord = {catalog: stored};
    if (stored.id !== "sample") {
      record.diskPath = next.diskPath;
      record.handle = next.handle;
      videoFolder.current = {id, record};
    }
    if (next.catalog.id === "sample") samples.current = next.catalog;
    latest.current = next;
    setSource(next);
    if (!persist) return;
    savePreference("library", id);
    writes.current = writes.current.then(async () => {
      try { await storeLibrary(record); }
      catch {
        try { await storeLibrary({catalog: stored, diskPath: record.diskPath}); }
        catch { setError("Browser storage is unavailable. This lineup will last for this session."); }
      }
    });
  }

  async function savedFolder(id: string) {
    const record = videoFolder.current?.record;
    return record?.catalog.id === id ? record : readLibrary(id);
  }

  async function openFolder(load: ReadFolder, automatic = false, restore = false) {
    const controller = begin();
    const {signal} = controller;
    const report = (error: unknown) => setError("Could not open this folder. " + (error instanceof Error ? error.message : "Choose it again."));
    let initial: FolderSelection | undefined;
    try { initial = await load(signal); }
    catch (error) {
      if (signal.aborted) return;
      report(error);
      if (!restore) return;
    }
    if (signal.aborted) return;
    if (!initial && !restore) {
      await choose();
      return;
    }
    // An unsuccessful folder choice leaves the existing subscription in place.
    following.current?.abort();
    following.current = controller;
    job.current = null;
    let handleId: string | undefined;
    async function publish(selection: FolderSelection, first: boolean) {
      const {name, entries, handle, diskPath} = selection;
      let id = handleId ?? selection.id;
      await writes.current;
      const before = latest.current;
      let previous: LibraryRecord | undefined = before.catalog.id === id ? before : await savedFolder(id);
      if (!previous && diskPath && before.catalog.id.startsWith("folder/") && before.catalog.name === name) {
        previous = before;
      }
      if (first && handle && previous?.handle && !await handle.isSameEntry(previous.handle)) {
        id = handleId = localFolderId(name) + "/" + crypto.randomUUID();
        previous = undefined;
      }
      const result = await scanFolder(entries, previous?.catalog, signal, selection.issues?.slice());
      signal.throwIfAborted();
      const current = latest.current;
      const allChannelInterval = current.catalog.allChannelInterval;
      const catalog = buildCatalog(id, name, result.groups, result.ads,
        current.catalog.id === id ? current.catalog : previous?.catalog, result.issues, undefined, allChannelInterval);
      // Directory handles produce new File objects even for unchanged videos.
      if (handle && current.catalog.id === id) {
        for (const [key, source] of current.files) {
          if (result.files.has(key)) result.files.set(key, source);
        }
      }
      const display = catalog.stations.length ? catalog : applyAllChannelInterval(samples.current, allChannelInterval);
      commit({catalog: display, files: result.files, folderId: id, handle, diskPath, automatic, connected: true}, true, catalog);
      if (!job.current) setError("");
    }
    await observeFolder(initial, load, signal, publish, report);
  }

  function fromHandle(handle: Directory, id = localFolderId(handle.name)) {
    return openFolder(async signal => ({name: handle.name, id, entries: await walkDirectory(handle, signal), handle}));
  }
  function fromDisk(path?: string, automatic = path === undefined, restore = false) {
    setBrowsing(false);
    return openFolder(async signal => {
      const result = await readDiskLibrary(path, signal);
      if (!result) return;
      return {...result, id: "disk/" + result.path, diskPath: result.path};
    }, automatic, restore);
  }
  async function choose() {
    setError("");
    if (localViewer) { setBrowsing(true); return; }
    if (!picker) { setError("Open Rabbit Ears on this computer to read a folder."); return; }
    try {
      const handle = await picker.call(window, {id: "rabbit-ears-library", mode: "read"});
      await fromHandle(handle);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("The browser could not open this folder. Open Rabbit Ears on this computer to choose it.");
    }
  }
  async function openVideoChannels(id: string | null, onStartup = false) {
    const {signal} = begin();
    if (!id || id === "default" || (!localViewer && id.startsWith("disk/"))) {
      if (localViewer) await fromDisk(undefined, true, onStartup);
      else if (!onStartup) await choose();
      return;
    }
    const record = await savedFolder(id);
    if (signal.aborted) return;
    if (onStartup && record?.catalog.stations.length) {
      const catalog = applyAllChannelInterval(record.catalog, latest.current.catalog.allChannelInterval);
      commit({...record, catalog, folderId: id, files: new Map(), connected: false}, false);
    }
    const path = record?.diskPath ?? (id.startsWith("disk/") ? id.slice(5) : undefined);
    if (path && localViewer) { await fromDisk(path, false, onStartup); return; }
    if (record?.handle) {
      try {
        const permission = onStartup ? await record.handle.queryPermission({mode: "read"})
          : await record.handle.requestPermission({mode: "read"});
        if (permission === "granted" && !signal.aborted) { await fromHandle(record.handle, id); return; }
      } catch { /* The saved handle may need to be chosen again. */ }
    }
    if (!onStartup && !signal.aborted) await choose();
  }
  async function reconnect() {
    const active = preference("library");
    let id = videoFolder.current?.id ?? (active === "sample" ? preference("video-library") : active);
    if (!id && active === "sample") {
      // Older versions kept the folder records but lost the selection when switching to samples.
      const {signal} = begin();
      const folders = (await readFolderIds()).filter(key => localViewer || key.startsWith("folder/"));
      if (signal.aborted) return;
      if (folders.length > 1) { await choose(); return; }
      id = folders[0] ?? null;
    }
    await openVideoChannels(id);
  }
  async function useSamples() {
    const {signal} = begin();
    await writes.current;
    const saved = await readLibrary("sample");
    if (!signal.aborted) {
      following.current?.abort();
      following.current = null;
      if (videoFolder.current) savePreference("video-library", videoFolder.current.id);
      const catalog = sampleCatalog(sampleStart(), saved?.catalog ?? samples.current, latest.current.catalog.allChannelInterval);
      commit({catalog, files: new Map(), connected: true});
    }
  }

  useEffect(() => {
    const {signal} = begin();
    void (async () => {
      const id = preference("library");
      const initialSamples = samples.current;
      const restore = (saved?: Catalog) => sampleCatalog(sampleStart(), saved, latest.current.catalog.allChannelInterval);
      // Persist the handoff so another tab or reload sees the same upcoming show.
      const catalog = await editLibraryCatalog("sample", restore).catch(async () => {
        const saved = await readLibrary("sample");
        return saved && restore(saved.catalog);
      });
      if (signal.aborted) return;
      if (catalog && samples.current === initialSamples) {
        commit({catalog, files: new Map(), connected: true}, false);
      }
      if (id !== "sample") await openVideoChannels(id, true);
    })();
    return () => { job.current?.abort(); following.current?.abort(); };
  }, []);

  function changeBreaks(stationId: string, changes: Partial<BreakSettings>) {
    const current = latest.current;
    if (current.catalog.id !== source.catalog.id) return;
    const catalog = setBreakSettings(current.catalog, stationId, changes);
    if (catalog !== current.catalog) commit({...current, catalog});
  }
  function setIntervalForAll(interval: BreakInterval) {
    const current = latest.current;
    const catalog = applyAllChannelInterval(current.catalog, saveAllChannelInterval(interval));
    commit({...current, catalog});
  }
  return {source, error, browsing, closeBrowser: () => setBrowsing(false), fromDisk,
    choose, reconnect, useSamples, changeBreaks, setIntervalForAll};
}
