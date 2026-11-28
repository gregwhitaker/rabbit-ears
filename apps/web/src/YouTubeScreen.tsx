import {useLayoutEffect, useRef, useState} from "react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import type {Catalog, Media, Station} from "./catalog";

interface Player {
  loadVideoById(options: {videoId: string; startSeconds: number}): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}
interface PlayerAPI {
  Player: new (element: HTMLElement, options: {
    width: string; height: string; videoId: string; playerVars: {origin: string; playsinline: number};
    events: {
      onReady(event: {target: Player}): void;
      onStateChange(event: {data: number}): void;
      onError(event: {data: number}): void;
      onAutoplayBlocked(): void;
    };
  }) => Player;
}
const youtubeWindow = window as Window & {YT?: PlayerAPI; onYouTubeIframeAPIReady?: () => void};
let loading: Promise<PlayerAPI> | undefined;

function loadPlayerAPI() {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (loading) return loading;
  loading = new Promise<PlayerAPI>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = youtubeWindow.onYouTubeIframeAPIReady;
    const timeout = setTimeout(fail, 15_000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      youtubeWindow.onYouTubeIframeAPIReady = previous;
      loading = undefined;
      reject(new Error("The YouTube player could not connect."));
    }
    youtubeWindow.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      youtubeWindow.onYouTubeIframeAPIReady = previous;
      if (youtubeWindow.YT?.Player) resolve(youtubeWindow.YT);
      else fail();
      previous?.();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

function setSound(player: Player, muted: boolean, volume: number) {
  player.setVolume(Math.round(volume * 100));
  if (muted) player.mute();
  else player.unMute();
}

interface Props {station: Station; media: Catalog["media"]; muted: boolean; volume: number}

export function YouTubeScreen(props: Props) {
  if (props.station.youtube?.unavailable) return <div className="glass lit" data-testid="screen">
    <div className="signal-card"><strong>YouTube lineup unavailable</strong>
      <span>Paste the link again to refresh this station.</span>
      <a href={props.station.youtube.url} target="_blank" rel="noreferrer">Open source on YouTube</a></div>
  </div>;
  return <EmbeddedYouTubeScreen {...props}/>;
}

function EmbeddedYouTubeScreen(props: Props) {
  const latest = useRef(props);
  latest.current = props;
  const mount = useRef<HTMLDivElement>(null);
  const ready = useRef<Player | undefined>(undefined);
  const retry = useRef<() => void>(() => {});
  const [program, setProgram] = useState<Media>();
  const [problem, setProblem] = useState("");
  const [blocked, setBlocked] = useState(false);

  useLayoutEffect(() => {
    if (ready.current) setSound(ready.current, props.muted, props.volume);
  }, [props.muted, props.volume]);

  useLayoutEffect(() => {
    const host = mount.current!;
    let generation = 0;
    let player: Player | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let readyTimeout: ReturnType<typeof setTimeout> | undefined;
    let end = 0;
    function stop() {
      generation++;
      clearTimeout(timer);
      clearTimeout(readyTimeout);
      ready.current = undefined;
      player?.destroy();
      player = undefined;
      host.replaceChildren();
    }
    function tune() {
      if (!ready.current || document.hidden) return;
      const {station, media} = latest.current;
      const now = Date.now();
      const live = getOnAir(activeSchedule(station.timeline, now), now);
      const item = media[live.segment.mediaId];
      end = live.endsAtMs;
      setProgram(item);
      setBlocked(false);
      if (item?.youtubeId) {
        ready.current.getIframe().title = item.title + " on YouTube";
        ready.current.loadVideoById({videoId: item.youtubeId, startSeconds: live.sourceTimeMs / 1000});
      }
    }
    // YouTube owns playback and ads. Let the embed finish, then rejoin the
    // station clock. Tuning back always samples the clock immediately.
    function next(action: () => void) {
      clearTimeout(timer);
      timer = setTimeout(action, Math.max(0, end - Date.now() + 5));
    }
    async function start() {
      stop();
      end = 0;
      if (document.hidden) return;
      const token = generation;
      const active = () => token === generation && !document.hidden;
      setProblem("");
      setBlocked(false);
      retry.current = start;
      try {
        const api = await loadPlayerAPI();
        if (!active()) return;
        const {station, media} = latest.current;
        const now = Date.now();
        const {segment} = getOnAir(activeSchedule(station.timeline, now), now);
        const first = media[segment.mediaId];
        if (!first?.youtubeId) throw new Error("Missing YouTube video.");
        setProgram(first);
        const element = document.createElement("div");
        host.append(element);
        readyTimeout = setTimeout(() => {
          if (active()) { stop(); setProblem("The YouTube player could not connect."); }
        }, 15_000);
        player = new api.Player(element, {
          width: "100%", height: "100%", videoId: first.youtubeId, playerVars: {origin: location.origin, playsinline: 1},
          events: {
            onReady({target}) {
              if (!active()) return;
              clearTimeout(readyTimeout);
              ready.current = target;
              setSound(target, latest.current.muted, latest.current.volume);
              retry.current = tune;
              tune();
            },
            onStateChange({data}) {
              if (!active()) return;
              if (data === 1) setBlocked(false);
              if (data === 0) next(tune);
            },
            onAutoplayBlocked() { if (active()) setBlocked(true); },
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
    function visibility() { if (document.hidden) stop(); else void start(); }
    void start();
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

  return <div className="glass youtube-glass" data-testid="screen">
    <div ref={mount} className="youtube-player" hidden={!!problem}/>
    {problem && <div className="youtube-problem" role="status"><span>{problem}</span>
      <button className="screen-action" onClick={() => retry.current()}>Retry player</button></div>}
    <div className="youtube-caption">
      <a href={program?.youtubeId ? "https://www.youtube.com/watch?v=" + program.youtubeId : props.station.youtube?.url}
        target="_blank" rel="noreferrer">YouTube · {program?.title ?? props.station.name}</a>
      {blocked && <button onClick={() => retry.current()}>Play live</button>}
    </div>
  </div>;
}
