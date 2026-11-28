import {useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import type {Catalog, Media, Station} from "./catalog";
import {ChannelInfo} from "./ChannelInfo";
import {TuningInterference} from "./TuningInterference";
import {readYouTubeAspectRatio, type YouTubePictureSize} from "./youtube";
import {loadPlayerAPI, type Player} from "./youtubePlayer";

function setSound(player: Player, muted: boolean, volume: number) {
  if (muted) player.mute();
  player.setVolume(Math.round(volume * 100));
  if (!muted) player.unMute();
}

interface Props {
  station: Station; selected: boolean; media: Catalog["media"]; scheduledProgram: Media; showNumber: boolean;
  muted: boolean; volume: number; scanlines: boolean; pictureSize: YouTubePictureSize;
}
const receptionMs = 5000;
type Reception = {phase: "tuning"} | {phase: "receiving"; startedAt: number};

export function YouTubeScreen({scanlines, ...props}: Props) {
  return <div className={"glass lit youtube-glass" + (scanlines ? " scanlines" : "")} aria-hidden={!props.selected} inert={!props.selected}
    data-testid={props.selected ? "screen" : undefined}>
    {props.station.youtube?.unavailable ? <div className="signal-card"><strong>YouTube lineup unavailable</strong>
      <span>Paste the link again to refresh this station.</span>
      <a href={props.station.youtube.url} target="_blank" rel="noreferrer">Open source on YouTube</a></div>
      : <EmbeddedYouTubeScreen key={props.station.youtube?.starter ? "starter" : "uploads"} {...props}/>}
  </div>;
}

function EmbeddedYouTubeScreen(props: Omit<Props, "scanlines">) {
  const latest = useRef(props);
  latest.current = props;
  const mount = useRef<HTMLDivElement>(null);
  const ready = useRef<Player | undefined>(undefined);
  const retry = useRef<() => void>(() => {});
  const selectStation = useRef<() => void>(() => {});
  const dismissInterference = useRef<() => void>(() => {});
  const [loadedProgram, setLoadedProgram] = useState<Media>();
  const videoId = loadedProgram?.youtubeId;
  const [controls, setControls] = useState(false);
  const [problem, setProblem] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [reception, setReception] = useState<Reception>();
  const elapsed = useMemo(() => props.selected && reception?.phase === "receiving"
    ? performance.now() - reception.startedAt : 0, [props.selected, reception]);
  const phase = props.selected && elapsed < receptionMs ? reception?.phase : undefined;
  const fill = props.pictureSize !== "fit";

  useLayoutEffect(() => {
    if (controls) ready.current?.getIframe().focus({preventScroll: true});
  }, [controls]);

  useLayoutEffect(() => {
    const host = mount.current!;
    host.style.removeProperty("--video-aspect");
    if (!videoId || !fill) return;
    const request = new AbortController();
    void readYouTubeAspectRatio(videoId, request.signal).then(ratio => {
      if (ratio && !request.signal.aborted) host.style.setProperty("--video-aspect", String(ratio));
    }).catch(() => { /* Keep the widescreen framing when dimensions are unavailable. */ });
    return () => request.abort();
  }, [videoId, fill]);

  useLayoutEffect(() => {
    if (ready.current && latest.current.selected) setSound(ready.current, props.muted, props.volume);
  }, [props.muted, props.volume]);

  useLayoutEffect(() => {
    const host = mount.current!;
    let generation = 0;
    let player: Player | undefined;
    let starting = false;
    let autoplayBlocked = false;
    let standbyTimer: ReturnType<typeof setTimeout> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let readyTimeout: ReturnType<typeof setTimeout> | undefined;
    let receptionTimer: ReturnType<typeof setTimeout> | undefined;
    let loadFrame = 0;
    let waitingForPicture = true;
    let captionDefaultPending = false;
    let end = 0;
    function applyCaptionDefault() {
      const target = ready.current;
      if (captionDefaultPending && target?.getOptions("captions")?.includes("track")) {
        // YouTube can restore a saved track after loading a muted video.
        captionDefaultPending = false;
        target.setOption("captions", "track", {});
      }
    }
    function clearInterference() {
      clearTimeout(receptionTimer);
      waitingForPicture = false;
      setReception(undefined);
    }
    function beginTuning() {
      clearTimeout(receptionTimer);
      waitingForPicture = true;
      setReception({phase: "tuning"});
    }
    function stop() {
      generation++;
      starting = false;
      clearTimeout(standbyTimer);
      clearTimeout(timer);
      clearTimeout(readyTimeout);
      clearTimeout(receptionTimer);
      cancelAnimationFrame(loadFrame);
      loadFrame = 0;
      ready.current = undefined;
      player?.destroy();
      player = undefined;
      host.replaceChildren();
    }
    function loadCurrentProgram() {
      loadFrame = 0;
      const {station, selected, media, muted, volume} = latest.current;
      const target = ready.current;
      if (!target || document.hidden) return;
      const now = Date.now();
      const live = getOnAir(activeSchedule(station.timeline, now), now);
      const item = media[live.segment.mediaId];
      end = live.endsAtMs;
      autoplayBlocked = false;
      setBlocked(false);
      if (!item?.youtubeId) {
        stop();
        setProblem("This program is unavailable. The next program will air on schedule.");
        retry.current = start;
        next(start);
        return;
      }
      setLoadedProgram(item);
      if (selected) setSound(target, muted, volume);
      else target.mute();
      target.getIframe().title = item.title + " on YouTube";
      if (waitingForPicture) {
        clearTimeout(receptionTimer);
        // Offer a way into a stalled player while keeping slow starts covered.
        receptionTimer = setTimeout(() => setBlocked(true), 10_000);
      }
      captionDefaultPending = import.meta.env.MODE === "pages";
      target.loadVideoById({videoId: item.youtubeId, startSeconds: live.sourceTimeMs / 1000});
    }
    // Let the current program (and any YouTube ads) finish before loading the next slot.
    function next(action: () => void) {
      clearTimeout(timer);
      timer = setTimeout(action, Math.max(0, end - Date.now() + 5));
    }
    async function start() {
      if (starting || player || document.hidden) return;
      starting = true;
      clearTimeout(standbyTimer);
      clearTimeout(timer);
      const token = generation;
      const active = () => token === generation && !document.hidden;
      setProblem("");
      setBlocked(false);
      beginTuning();
      retry.current = start;
      try {
        const api = await loadPlayerAPI();
        if (!active()) return;
        const element = document.createElement("div");
        host.append(element);
        readyTimeout = setTimeout(() => {
          if (active()) { stop(); setProblem("The YouTube player could not connect."); }
        }, 15_000);
        // Mute before loading a program, including on a freshly created embed.
        player = new api.Player(element, {
          width: "100%", height: "100%", playerVars: {origin: location.origin, playsinline: 1, autoplay: 0, mute: 1},
          events: {
            onReady({target}) {
              if (!active()) return;
              clearTimeout(readyTimeout);
              ready.current = target;
              starting = false;
              retry.current = loadCurrentProgram;
              target.mute();
              loadFrame = requestAnimationFrame(loadCurrentProgram);
            },
            onApiChange() {
              if (active()) applyCaptionDefault();
            },
            onStateChange({data}) {
              if (!active() || loadFrame) return;
              if (data === 1) {
                applyCaptionDefault();
                autoplayBlocked = false;
                setBlocked(false);
                if (waitingForPicture) {
                  waitingForPicture = false;
                  clearTimeout(receptionTimer);
                  setReception({phase: "receiving", startedAt: performance.now()});
                  receptionTimer = setTimeout(clearInterference, receptionMs);
                }
              }
              if (data === 0) next(() => {
                if (!latest.current.selected) beginTuning();
                loadCurrentProgram();
              });
            },
            onAutoplayBlocked() {
              if (active()) { autoplayBlocked = true; clearInterference(); setBlocked(true); }
            },
            onError() {
              if (!active()) return;
              stop();
              setProblem("This video can’t play here. The next program will air on schedule.");
              retry.current = start;
              if (end > 0) next(start);
            }
          }
        });
      } catch {
        if (active()) { stop(); setProblem("The YouTube player could not connect."); }
      }
    }
    function select() {
      clearTimeout(standbyTimer);
      if (document.hidden) return;
      const {selected, muted, volume} = latest.current;
      const target = ready.current;
      if (!selected) {
        target?.mute();
        setControls(false);
        if (!player && !starting) standbyTimer = setTimeout(start, 350);
      } else if (!target) {
        void start();
      } else if (autoplayBlocked || target.getPlayerState() === 2) {
        // Some browsers suspend covered video. Rejoin the clock if it actually paused.
        beginTuning();
        loadCurrentProgram();
      } else {
        // A healthy neighbor is already on air. Raising its glass and restoring
        // the cabinet audio preserves the video, playhead and native control state.
        setSound(target, muted, volume);
      }
    }
    function visibility() { if (document.hidden) stop(); else select(); }
    dismissInterference.current = clearInterference;
    selectStation.current = select;
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("freeze", stop);
    document.addEventListener("resume", visibility);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", visibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("freeze", stop);
      document.removeEventListener("resume", visibility);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", visibility);
    };
  }, []);

  useLayoutEffect(() => {
    selectStation.current();
  }, [props.selected]);

  return <>
    <div className="youtube-view" data-reception={phase} aria-busy={phase === "tuning"} hidden={!!problem}
      style={{"--reception-time": receptionMs + "ms", "--reception-delay": -elapsed + "ms"} as CSSProperties} onPointerLeave={event => {
      if (event.pointerType === "mouse") setControls(false);
    }}>
      <div ref={mount} className="youtube-player" data-picture={controls ? "fit" : props.pictureSize} inert={!controls}/>
      {phase && !problem && <TuningInterference receiving={phase === "receiving"} duration={receptionMs} elapsed={elapsed}/>}
      <button type="button" className="youtube-controls" aria-pressed={controls} onClick={() => {
        dismissInterference.current(); setControls(!controls);
      }}>
        <span>{controls ? "Hide YouTube controls" : "Show YouTube controls"}</span>
      </button>
    </div>
    {props.selected && props.showNumber && <ChannelInfo station={props.station} program={loadedProgram ?? props.scheduledProgram}/>}
    {problem && <div className="signal-card" role="status"><span>{problem}</span>
      <button className="screen-action" onClick={() => retry.current()}>Retry player</button></div>}
    {blocked && !problem && <button className="screen-action" onClick={() => {
      dismissInterference.current(); retry.current();
    }}>Play live</button>}
  </>;
}
