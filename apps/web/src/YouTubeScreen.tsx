import {useLayoutEffect, useRef, useState, type CSSProperties} from "react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import type {Catalog, Station} from "./catalog";
import {TuningInterference} from "./TuningInterference";
import {readYouTubeAspectRatio, type YouTubePictureSize} from "./youtube";
import {loadPlayerAPI, type Player} from "./youtubePlayer";

function setSound(player: Player, muted: boolean, volume: number) {
  player.setVolume(Math.round(volume * 100));
  if (muted) player.mute();
  else player.unMute();
}

interface Props {station?: Station; media: Catalog["media"]; muted: boolean; volume: number; scanlines: boolean; pictureSize: YouTubePictureSize}
const receptionMs = 5000;

export function YouTubeScreen({scanlines, ...props}: Props) {
  return <div className={"glass lit youtube-glass" + (scanlines ? " scanlines" : "")} aria-hidden={!props.station} inert={!props.station}
    data-testid={props.station ? "screen" : undefined}>
    {props.station?.youtube?.unavailable ? <div className="signal-card"><strong>YouTube lineup unavailable</strong>
      <span>Paste the link again to refresh this station.</span>
      <a href={props.station.youtube.url} target="_blank" rel="noreferrer">Open source on YouTube</a></div>
      : <EmbeddedYouTubeScreen {...props}/>}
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
  const previousStation = useRef(props.station?.id);
  const [videoId, setVideoId] = useState<string>();
  const [controls, setControls] = useState(false);
  const [problem, setProblem] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [reception, setReception] = useState<"tuning" | "receiving">();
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
    if (ready.current && latest.current.station) setSound(ready.current, props.muted, props.volume);
  }, [props.muted, props.volume]);

  useLayoutEffect(() => {
    const host = mount.current!;
    let generation = 0;
    let player: Player | undefined;
    let starting = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let readyTimeout: ReturnType<typeof setTimeout> | undefined;
    let receptionTimer: ReturnType<typeof setTimeout> | undefined;
    let loadFrame = 0;
    let waitingForPicture = false;
    let end = 0;
    function clearInterference() {
      clearTimeout(receptionTimer);
      waitingForPicture = false;
      setReception(undefined);
    }
    function beginTuning() {
      clearTimeout(receptionTimer);
      waitingForPicture = true;
      setReception("tuning");
    }
    function stop() {
      generation++;
      starting = false;
      clearTimeout(timer);
      clearTimeout(readyTimeout);
      clearTimeout(receptionTimer);
      cancelAnimationFrame(loadFrame);
      loadFrame = 0;
      host.style.visibility = "hidden";
      ready.current = undefined;
      player?.destroy();
      player = undefined;
      host.replaceChildren();
    }
    function loadCurrentProgram() {
      loadFrame = 0;
      const {station, media, muted, volume} = latest.current;
      const target = ready.current;
      if (!station || !target || document.hidden) return;
      const now = Date.now();
      const live = getOnAir(activeSchedule(station.timeline, now), now);
      const item = media[live.segment.mediaId];
      end = live.endsAtMs;
      setBlocked(false);
      if (!item?.youtubeId) {
        stop();
        setProblem("This program is unavailable. The next program will air on schedule.");
        retry.current = start;
        next(start);
        return;
      }
      setVideoId(item.youtubeId);
      setSound(target, muted, volume);
      target.getIframe().title = item.title + " on YouTube";
      if (waitingForPicture) {
        clearTimeout(receptionTimer);
        // Offer a way into a stalled player while keeping slow starts covered.
        receptionTimer = setTimeout(() => setBlocked(true), 10_000);
      }
      target.loadVideoById({videoId: item.youtubeId, startSeconds: live.sourceTimeMs / 1000});
    }
    function tune() {
      if (!ready.current || !latest.current.station || document.hidden) return;
      if (host.style.visibility === "visible" && !loadFrame) {
        loadCurrentProgram();
      } else {
        // Present a newly selected player before asking it to play. A retry
        // on an already visible player can use the click's user activation.
        host.style.visibility = "visible";
        cancelAnimationFrame(loadFrame);
        loadFrame = requestAnimationFrame(loadCurrentProgram);
      }
    }
    // YouTube owns playback and ads. Let the embed finish, then rejoin the
    // station clock. Tuning back always samples the clock immediately.
    function next(action: () => void) {
      clearTimeout(timer);
      timer = setTimeout(action, Math.max(0, end - Date.now() + 5));
    }
    async function start() {
      if (starting || player || document.hidden) return;
      starting = true;
      host.style.visibility = "hidden";
      const token = generation;
      const active = () => token === generation && !document.hidden;
      setProblem("");
      setBlocked(false);
      if (latest.current.station) beginTuning();
      retry.current = start;
      try {
        const api = await loadPlayerAPI();
        if (!active()) return;
        const element = document.createElement("div");
        host.append(element);
        readyTimeout = setTimeout(() => {
          if (active()) { stop(); setProblem("The YouTube player could not connect."); }
        }, 15_000);
        // An empty player can serve either neighbor. Supplying a video here
        // would cue its poster before the tuner gets to request the live frame.
        player = new api.Player(element, {
          width: "100%", height: "100%", playerVars: {origin: location.origin, playsinline: 1, autoplay: 0},
          events: {
            onReady({target}) {
              if (!active()) return;
              clearTimeout(readyTimeout);
              ready.current = target;
              starting = false;
              retry.current = tune;
              if (latest.current.station) tune();
              else target.mute();
            },
            onStateChange({data}) {
              if (!active() || loadFrame || !latest.current.station) return;
              if (data === 1) {
                setBlocked(false);
                if (waitingForPicture) {
                  waitingForPicture = false;
                  clearTimeout(receptionTimer);
                  setReception("receiving");
                  receptionTimer = setTimeout(clearInterference, receptionMs);
                }
              }
              if (data === 0) next(tune);
            },
            onAutoplayBlocked() {
              if (active() && latest.current.station) { clearInterference(); setBlocked(true); }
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
      clearTimeout(timer);
      end = 0;
      setProblem("");
      setControls(false);
      setBlocked(false);
      if (document.hidden) return;
      if (latest.current.station) {
        beginTuning();
        if (ready.current) tune();
        else void start();
      } else {
        stop();
        clearInterference();
        setVideoId(undefined);
        // Let the selected station load first when the dial is moving quickly.
        timer = setTimeout(start, 350);
      }
    }
    function visibility() { if (document.hidden) stop(); else select(); }
    dismissInterference.current = clearInterference;
    selectStation.current = select;
    select();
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
    if (previousStation.current !== props.station?.id) {
      previousStation.current = props.station?.id;
      selectStation.current();
    }
  }, [props.station?.id]);

  return <>
    <div className="youtube-view" data-reception={reception} aria-busy={!!props.station && reception === "tuning"} hidden={!!problem}
      style={{"--reception-time": receptionMs + "ms"} as CSSProperties} onPointerLeave={event => {
      if (event.pointerType === "mouse") setControls(false);
    }}>
      <div ref={mount} className="youtube-player" data-picture={controls ? "fit" : props.pictureSize} inert={!controls}/>
      {props.station && reception && !problem && <TuningInterference receiving={reception === "receiving"} duration={receptionMs}/>}
      <button type="button" className="youtube-controls" aria-pressed={controls} onClick={() => {
        dismissInterference.current(); setControls(!controls);
      }}>
        <span>{controls ? "Hide YouTube controls" : "Show YouTube controls"}</span>
      </button>
    </div>
    {problem && <div className="signal-card" role="status"><span>{problem}</span>
      <button className="screen-action" onClick={() => retry.current()}>Retry player</button></div>}
    {blocked && !problem && <button className="screen-action" onClick={() => {
      dismissInterference.current(); retry.current();
    }}>Play live</button>}
  </>;
}
