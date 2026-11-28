import {useEffect, useRef, useState} from "react";
import type {BreakInterval} from "@rabbit-ears/schedule";
import {applyAllChannelInterval, buildCatalog, sampleCatalog, setBreakSettings, type BreakSettings} from "./catalog";
import {localFolderId, scanFolder, walkDirectory, type LocalMedia} from "./folder";
import {observeFolder, type FolderSelection, type ReadFolder} from "./observeFolder";
import {readDiskLibrary} from "./disk";
import {preference, readAllChannelInterval, readLibrary, saveAllChannelInterval, savePreference, storeLibrary,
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
  const [browsing, setBrowsing] = useState(false);
  const job = useRef<AbortController | null>(null);
  const following = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const writes = useRef(Promise.resolve());

  function begin() {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setNotice("");
    return controller;
  }

  function commit(next: Source, persist = true, stored = next.catalog) {
    if (next.catalog.id === "sample") samples.current = next.catalog;
    latest.current = next;
    setSource(next);
    if (!persist) return;
    savePreference("library", next.automatic ? "default" : next.folderId ?? next.catalog.id);
    writes.current = writes.current.then(async () => {
      const record = {catalog: stored, diskPath: stored.id === "sample" ? undefined : next.diskPath};
      try { await storeLibrary({...record, handle: stored.id === "sample" ? undefined : next.handle}); }
      catch {
        try { await storeLibrary(record); }
        catch { setNotice("Browser storage is unavailable. This lineup will last for this session."); }
      }
    });
  }

  async function openFolder(load: ReadFolder, automatic = false, restore = false) {
    const controller = begin();
    const {signal} = controller;
    setBusy(automatic ? "" : "Reading folder…");
    const report = (error: unknown) => setNotice("Could not open this folder. " + (error instanceof Error ? error.message : "Choose it again."));
    let initial: FolderSelection | undefined;
    try { initial = await load(signal); }
    catch (error) {
      if (signal.aborted) return;
      report(error);
      setBusy("");
      if (!restore) return;
    }
    if (signal.aborted) return;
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
      let previous: LibraryRecord | undefined = before.catalog.id === id ? before : await readLibrary(id);
      if (!previous && diskPath && before.catalog.id.startsWith("folder/") && before.catalog.name === name) {
        previous = before;
      }
      if (first && handle && previous?.handle && !await handle.isSameEntry(previous.handle)) {
        id = handleId = localFolderId(name) + "/" + crypto.randomUUID();
        previous = undefined;
      }
      const result = await scanFolder(entries, previous?.catalog, signal, (n, total) => {
        if (first && total && !automatic && !signal.aborted && !job.current) setBusy("Indexing videos · " + n + " / " + total);
      }, selection.issues?.slice());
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
      const waiting = !catalog.stations.length;
      const display = waiting ? applyAllChannelInterval(samples.current, allChannelInterval) : catalog;
      commit({catalog: display, files: result.files, folderId: id, handle, diskPath, automatic, connected: true}, true, catalog);
      if (first || current.catalog.id === "sample" || !current.connected) {
        const count = catalog.issues.length;
        if (waiting && first && !automatic) setNotice("Watching “" + name + "” for playable videos.");
        else if (!waiting && count && first && !automatic) setNotice(count + (count === 1 ? " file needs" : " files need") + " attention. See Menu for details.");
        else setNotice("");
      }
    }
    await observeFolder(initial, load, signal, publish, report);
    if (!signal.aborted && !job.current) setBusy("");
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
    setNotice("");
    if (localViewer) { setBrowsing(true); return; }
    if (!picker) { setNotice("Open Rabbit Ears on this computer to read a folder."); return; }
    try {
      const handle = await picker.call(window, {id: "rabbit-ears-library", mode: "read"});
      await fromHandle(handle);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setNotice("The browser could not open this folder. Open Rabbit Ears on this computer to choose it.");
    }
  }
  async function reconnect() {
    const {handle, folderId, diskPath, automatic} = latest.current;
    if (diskPath) { await fromDisk(diskPath, automatic); return; }
    if (!handle) { await choose(); return; }
    try {
      if (await handle.requestPermission({mode: "read"}) === "granted") { await fromHandle(handle, folderId); return; }
    } catch { /* The handle may have been revoked. */ }
    await choose();
  }
  async function useSamples() {
    const {signal} = begin();
    setBusy("");
    await writes.current;
    const saved = await readLibrary("sample");
    if (!signal.aborted) {
      following.current?.abort();
      following.current = null;
      commit({catalog: sampleCatalog(sampleStart(), saved?.catalog, latest.current.catalog.allChannelInterval), files: new Map(), connected: true});
    }
  }

  useEffect(() => {
    const {signal} = begin();
    void (async () => {
      const id = preference("library");
      const initialSamples = samples.current;
      const saved = await readLibrary("sample");
      if (signal.aborted) return;
      if (saved && samples.current === initialSamples) {
        commit({catalog: sampleCatalog(sampleStart(), saved.catalog, latest.current.catalog.allChannelInterval), files: new Map(), connected: true}, false);
      }
      if (!id || id === "default") {
        if (localViewer) await fromDisk(undefined, true, true);
        return;
      }
      if (id === "sample" || (!localViewer && id.startsWith("disk/"))) return;
      const record = await readLibrary(id);
      if (signal.aborted) return;
      if (!record) {
        if (id.startsWith("disk/")) await fromDisk(id.slice(5), false, true);
        return;
      }
      if (record.catalog.stations.length) {
        const catalog = applyAllChannelInterval(record.catalog, latest.current.catalog.allChannelInterval);
        commit({...record, catalog, folderId: id, files: new Map(), connected: false}, false);
      }
      if (record.diskPath) { await fromDisk(record.diskPath, false, true); return; }
      try {
        if (record.handle && await record.handle.queryPermission({mode: "read"}) === "granted" && !signal.aborted) {
          await fromHandle(record.handle, id);
        }
      } catch { /* Reconnect is available from the TV and the library. */ }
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
  return {source, busy, notice, browsing, closeBrowser: () => setBrowsing(false), fromDisk, clearNotice: () => setNotice(""),
    choose, reconnect, useSamples, changeBreaks, setIntervalForAll};
}
