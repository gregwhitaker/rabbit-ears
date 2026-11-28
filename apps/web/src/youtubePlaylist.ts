import type {Catalog, Media} from "./catalog";
import {loadPlayerAPI, type Player} from "./youtubePlayer";

export type ImportProgress = (done: number, total: number) => void;
const metadataLifetime = 7 * 24 * 60 * 60_000;

// Player events and getter updates can arrive separately. Read only once the
// requested ID and its cued metadata agree, and always release pending timers.
function waitForPlayer<T>(read: () => T | undefined, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void;
  const deadline = Date.now() + 12_000;
  return new Promise<T>((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, {once: true});
    function check() {
      try {
        const result = read();
        if (result !== undefined) resolve(result);
        else if (Date.now() >= deadline) reject(new Error("YouTube took too long to load the lineup. Try again."));
        else timer = setTimeout(check, 65);
      } catch (error) { reject(error); }
    }
    check();
  }).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
}

function readCuedVideo(player: Player, id: string, signal: AbortSignal, unavailable: () => boolean) {
  const requestedAt = Date.now();
  player.cueVideoById(id);
  return waitForPlayer<Media | null>(() => {
    if (unavailable()) return null;
    if (player.getPlayerState() !== 5 || new URL(player.getVideoUrl(), location.origin).searchParams.get("v") !== id) return;
    const details = player.getVideoData?.();
    if (details?.video_id && details.video_id !== id) return;
    if (details?.isLive || details?.isUpcoming) return null;
    const seconds = player.getDuration();
    if (Number.isFinite(seconds) && seconds > 0) {
      return {id: "yt/" + id, youtubeId: id, title: details?.title || player.getIframe().title || "YouTube video",
        durationMs: Math.round(seconds * 1000), youtubeCheckedAt: Date.now()};
    }
    if (Date.now() - requestedAt > 2000) return null;
  }, signal);
}

export async function readEmbeddedPlaylist(list: string, signal: AbortSignal, cached?: Catalog["media"], progress?: ImportProgress,
  limit?: number) {
  const api = await loadPlayerAPI();
  signal.throwIfAborted();
  const host = document.createElement("div");
  host.hidden = true;
  host.inert = true;
  const mount = host.appendChild(document.createElement("div"));
  document.body.append(host);
  let player: Player | undefined;
  let ready: Player | undefined;
  let errorCode = 0;
  function itemUnavailable() {
    if (!errorCode) return false;
    if ([2, 100, 101, 150].includes(errorCode)) return true;
    throw new Error("YouTube could not read this playlist. Try again later.");
  }
  try {
    // This player only cues thumbnails and reads metadata. Playback belongs to
    // the visible TV player after the complete lineup has been saved.
    player = new api.Player(mount, {
      width: "200", height: "200", playerVars: {origin: location.origin, playsinline: 1, autoplay: 0, listType: "playlist", list},
      events: {
        onReady({target}) { target.mute(); ready = target; },
        onError({data}) { errorCode = data; }
      }
    });
    const ids = await waitForPlayer(() => {
      const items = ready?.getPlaylist();
      if (items?.length) return items.slice();
      if (itemUnavailable()) return [];
    }, signal);
    const found = new Map<string, Media | null>();
    const programs: Media[] = [];
    const total = Math.min(limit ?? ids.length, ids.length);
    progress?.(0, total);
    for (const [index, id] of ids.entries()) {
      signal.throwIfAborted();
      let item = found.get(id);
      if (item === undefined) {
        const old = cached?.["yt/" + id];
        if (old?.youtubeCheckedAt && Date.now() - old.youtubeCheckedAt < metadataLifetime) {
          item = old;
        } else {
          errorCode = 0;
          item = await readCuedVideo(player, id, signal, itemUnavailable);
        }
        found.set(id, item);
      }
      if (item) programs.push(item);
      progress?.(limit ? programs.length : index + 1, total);
      if (programs.length === limit) break;
    }
    return programs;
  } finally {
    player?.destroy();
    host.remove();
  }
}
