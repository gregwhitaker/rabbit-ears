import {useLayoutEffect, useRef, useState} from "react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import {FolderOpen, Play, Radio} from "lucide-react";
import {stationNumber, type Media, type Station} from "./catalog";
import type {LocalMedia} from "./folder";

interface Props {
  station: Station;
  media: Media;
  file?: LocalMedia;
  sourceStartMs: number;
  muted: boolean;
  volume: number;
  on: boolean;
  connected: boolean;
  scanlines: boolean;
  showNumber: boolean;
  refresh: () => void;
  reconnect: () => void;
}

function silence(video: HTMLVideoElement) {
  video.muted = true;
  video.pause();
}

export function LiveScreen({station, media, file, sourceStartMs, muted, volume, on, connected,
  scanlines, showNumber, refresh, reconnect}: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const timeline = useRef(station.timeline);
  timeline.current = station.timeline;
  const [status, setStatus] = useState<"tuning" | "playing" | "blocked" | "missing">("tuning");
  const retry = useRef<() => void>(() => {});
  const [visible, setVisible] = useState(() => !document.hidden);
  const presenting = useRef(visible);
  const sound = useRef({muted, volume});
  sound.current = {muted, volume};
  const enabled = on && connected && visible;

  useLayoutEffect(() => {
    function hide() {
      presenting.current = false;
      if (video.current) silence(video.current);
      setVisible(false);
    }
    function visibility() {
      if (document.hidden) { hide(); return; }
      presenting.current = true;
      setVisible(true);
      refresh();
    }
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("freeze", hide);
    document.addEventListener("resume", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("freeze", hide);
      document.removeEventListener("resume", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", visibility);
    };
  }, [refresh]);

  useLayoutEffect(() => {
    const element = video.current;
    if (element && enabled && presenting.current) { element.muted = muted; element.volume = volume; }
  }, [muted, volume, enabled]);

  useLayoutEffect(() => {
    const element = video.current;
    if (!element || !enabled || !presenting.current || document.hidden) return;
    let alive = true;
    const url = file instanceof File ? URL.createObjectURL(file) : file ?? media.url;
    if (!url) { setStatus("missing"); return; }
    setStatus("tuning");
    let lastCheck = 0;
    let playPending = false;
    let blocked = false;
    function sync(tolerance: number) {
      if (!alive || !presenting.current || document.hidden || !element || element.readyState < 1) return false;
      const now = Date.now();
      const live = getOnAir(activeSchedule(timeline.current, now), now);
      if (live.segment.mediaId !== media.id || live.sourceStartMs !== sourceStartMs) {
        refresh();
        return false;
      }
      const target = Math.min(live.sourceTimeMs / 1000, Math.max(0, element.duration - 0.02));
      if (!element.seeking && Math.abs(element.currentTime - target) > tolerance) {
        element.currentTime = target;
      }
      return true;
    }
    function play() {
      if (!element || !element.paused || playPending || blocked || !sync(0.4)) return;
      playPending = true;
      element.play().catch((err: DOMException) => {
        if (!alive || err.name === "AbortError") return;
        blocked = err.name === "NotAllowedError";
        setStatus(blocked ? "blocked" : "missing");
      }).finally(() => { playPending = false; });
    }
    const resume = () => { blocked = false; play(); };
    retry.current = resume;
    const showLiveFrame = () => {
      if (!presenting.current || document.hidden || !element.isConnected) { silence(element); return; }
      if (!element.paused && sync(0.75) && !element.seeking && element.readyState >= element.HAVE_CURRENT_DATA) {
        setStatus("playing");
      }
    };
    const error = () => { if (alive) setStatus("missing"); };
    const check = () => {
      if (Date.now() - lastCheck < 3000) return;
      lastCheck = Date.now();
      sync(1.25);
    };
    element.addEventListener("loadedmetadata", play);
    element.addEventListener("canplay", play);
    element.addEventListener("seeked", showLiveFrame);
    element.addEventListener("playing", showLiveFrame);
    element.addEventListener("timeupdate", check);
    element.addEventListener("ended", refresh);
    element.addEventListener("error", error);
    element.muted = sound.current.muted;
    element.volume = sound.current.volume;
    element.src = url;
    element.load();
    // Give the browser the live start position while it is still loading metadata.
    element.currentTime = Math.max(0, (Date.now() - sourceStartMs) / 1000);
    return () => {
      alive = false;
      retry.current = () => {};
      element.removeEventListener("loadedmetadata", play);
      element.removeEventListener("canplay", play);
      element.removeEventListener("seeked", showLiveFrame);
      element.removeEventListener("playing", showLiveFrame);
      element.removeEventListener("timeupdate", check);
      element.removeEventListener("ended", refresh);
      element.removeEventListener("error", error);
      silence(element);
      element.removeAttribute("src");
      element.load();
      if (file instanceof File) URL.revokeObjectURL(url);
    };
  }, [media.id, media.url, file, enabled, sourceStartMs, refresh]);

  return <div className={"glass" + (on ? " lit" : "") + (scanlines && on ? " scanlines" : "")} data-testid="screen">
    {enabled && <video ref={video} muted={muted} playsInline preload="auto"
      style={{visibility: status === "playing" ? "visible" : "hidden"}} poster={media.poster} aria-label={media.title} />}
    {on && connected && showNumber && <div className="station-id" role="status"><strong>CH {stationNumber(station.number)}</strong>
      <span>{station.name}</span><small>{media.decade ? "Commercial · " : ""}{media.title}</small></div>}
    {on && !connected && <div className="signal-card"><FolderOpen/><strong>Reconnect your folder</strong>
      <button onClick={reconnect}>Choose folder</button></div>}
    {on && connected && status === "missing" && <div className="signal-card"><Radio/><strong>Signal unavailable</strong>
      <span>The next slot will air on schedule.</span></div>}
    {on && connected && status === "blocked" && <button className="screen-action" onClick={() => retry.current()}><Play size={19}/>Play live</button>}
  </div>;
}
