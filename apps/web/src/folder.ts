import {standardSpots, type Catalog, type Media, type StationGroup} from "./catalog";
import type {Directory} from "./storage";
import type {Decade} from "@rabbit-ears/schedule";
import {isCuePath, isVideoPath} from "../shared/localFolder";

export type LocalMedia = File | string;
export interface FolderEntry {path: string; source: LocalMedia; size: number; modified: number}
const collate = new Intl.Collator("en", {numeric: true, sensitivity: "base"});
const sortPath = (a: string, b: string) => collate.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);

export async function walkDirectory(handle: Directory, signal: AbortSignal): Promise<FolderEntry[]> {
  const entries: FolderEntry[] = [];
  async function visit(folder: Directory, prefix: string) {
    for await (const entry of folder.values()) {
      signal.throwIfAborted();
      if (entry.name.startsWith(".")) continue;
      const path = prefix + entry.name;
      if (entry.kind === "directory") await visit(entry, path + "/");
      else if (isVideoPath(path) || isCuePath(path)) {
        const file = await entry.getFile();
        entries.push({path, source: file, size: file.size, modified: file.lastModified});
      }
    }
  }
  await visit(handle, "");
  return entries;
}

export function localFolderId(name: string) { return "folder/" + name; }

export function folderFromFiles(files: FileList) {
  const name = files[0]?.webkitRelativePath?.split("/")[0] || "My videos";
  const entries: FolderEntry[] = [];
  for (const file of files) {
    // Directory inputs prefix every path with the chosen folder itself.
    const path = file.webkitRelativePath?.split("/").slice(1).join("/") || file.name;
    if (path.split("/").some(part => part.startsWith(".")) || !(isVideoPath(path) || isCuePath(path))) continue;
    entries.push({path, source: file, size: file.size, modified: file.lastModified});
  }
  return {id: localFolderId(name), name, entries};
}

function durationOf(source: LocalMedia, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const video = document.createElement("video");
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    const done = (duration?: number) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      if (typeof source !== "string") URL.revokeObjectURL(url);
      if (signal.aborted) reject(signal.reason);
      else if (duration && Number.isFinite(duration) && duration >= 1) resolve(duration);
      else reject(new Error("Unsupported or unreadable video"));
    };
    const abort = () => done();
    const timer = setTimeout(() => done(), 12000);
    signal.addEventListener("abort", abort, {once: true});
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => done(video.videoWidth ? Math.round(video.duration * 1000) : undefined);
    video.onerror = () => done();
    video.src = url;
  });
}

export async function scanFolder(entries: FolderEntry[], previous: Catalog | undefined, signal: AbortSignal, issues: string[] = []) {
  const files = new Map<string, LocalMedia>();
  const cueFiles = new Map(entries.filter(e => isCuePath(e.path)).map(e => [e.path, e.source]));
  const videos = entries.filter(e => isVideoPath(e.path))
    .sort((a, b) => sortPath(a.path, b.path));
  const media: (Media | undefined)[] = new Array(videos.length);
  let cursor = 0;
  async function scan() {
    while (cursor < videos.length) {
      signal.throwIfAborted();
      const index = cursor++;
      const {source, path, size, modified} = videos[index];
      const parts = path.split("/");
      const isCommercial = parts.length > 1 && parts[0].toLowerCase() === "commercials";
      const decadeMatch = /^(1970|1980|1990)s?$/i.exec(parts[1] ?? "");
      try {
        if (isCommercial && !decadeMatch) {
          issues.push(path + " — choose a 1970s, 1980s, or 1990s commercials folder.");
          continue;
        }
        const mediaId = "file/" + JSON.stringify([path, size, modified]);
        const durationMs = previous?.media[mediaId]?.durationMs ?? await durationOf(source, signal);
        const title = parts[parts.length - 1].replace(/\.[^.]+$/, "").replace(/_/g, " ");
        const item: Media = {id: mediaId, title, path, durationMs};
        if (isCommercial) item.decade = Number(decadeMatch![1]) as Decade;
        const cue = cueFiles.get(path + ".breaks.json") ?? cueFiles.get(path.replace(/\.[^.]+$/, ".breaks.json"));
        if (cue && !isCommercial) {
          try {
            const data = typeof cue === "string" ? await (await fetch(cue, {signal})).json() : JSON.parse(await cue.text());
            if (!Array.isArray(data.cuePointsMs) || !data.cuePointsMs.every((n: unknown) =>
              typeof n === "number" && Number.isFinite(n) && n > 0 && n < durationMs)) throw new Error();
            item.cuePointsMs = data.cuePointsMs;
          } catch { issues.push(path + " — break cues must be a cuePointsMs array inside the video duration."); }
        }
        media[index] = item;
        files.set(mediaId, source);
      } catch {
        signal.throwIfAborted();
        issues.push(path + " — this browser could not read the video.");
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(3, videos.length)}, scan));
  signal.throwIfAborted();
  const groups = new Map<string, StationGroup>();
  const ads = [...standardSpots];
  for (const item of media) {
    if (!item) continue;
    if (item.decade) { ads.push(item); continue; }
    const parts = item.path!.split("/");
    const grouped = parts.length > 1;
    const key = (grouped ? "directory/" : "single/") + parts[0];
    const group = groups.get(key) ?? {id: key, name: grouped ? parts[0] : item.title, programs: []};
    group.programs.push(item);
    groups.set(key, group);
  }
  return {groups: [...groups.values()], ads, issues, files};
}
