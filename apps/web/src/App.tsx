import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {X} from "lucide-react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import {Cabinet} from "./Cabinet";
import {FolderPicker} from "./FolderPicker";
import {LiveScreen} from "./LiveScreen";
import {YouTubeScreen} from "./YouTubeScreen";
import {TvMenu} from "./TvMenu";
import {TvGuide} from "./TvGuide";
import {useLibrary} from "./useLibrary";
import {useYouTubeStations} from "./useYouTubeStations";
import {preference, savePreference} from "./storage";
import {guideChannel, type Channel} from "./catalog";

export function App() {
  const lib = useLibrary();
  const {source} = lib;
  const youtube = useYouTubeStations(source.catalog);
  const {catalog} = youtube;
  const [selection, setSelection] = useState({library: catalog.id, id: preference("channel." + catalog.id)});
  const stationId = selection.library === catalog.id ? selection.id : preference("channel." + catalog.id);
  const station = catalog.stations.find(st => st.id === stationId) ?? catalog.stations[0];
  const guideOn = stationId === guideChannel.id;
  const channel = guideOn ? guideChannel : station;
  const dial = useMemo(() => [guideChannel, ...catalog.stations], [catalog.stations]);
  const [now, setNow] = useState(Date.now);
  const refresh = useCallback(() => setNow(Date.now()), []);
  const live = getOnAir(activeSchedule(station.timeline, now), now);
  const media = catalog.media[live.segment.mediaId];

  const [on, setOn] = useState(preference("power") !== "off");
  const [muted, setMuted] = useState(preference("muted") !== "false");
  const [volume, setVolume] = useState(() => {
    const value = Number(preference("volume") ?? "0.65");
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.65;
  });
  const [scanlines, setScanlines] = useState(preference("scanlines") !== "off");
  const [menuOpen, setMenuOpen] = useState(false);
  const [showNumber, setShowNumber] = useState(false);
  const [message, setMessage] = useState("");
  const [full, setFull] = useState(false);
  const room = useRef<HTMLElement>(null);
  const numberTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const digitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const digits = useRef("");

  const flash = useCallback(() => {
    clearTimeout(numberTimer.current);
    setShowNumber(true);
    numberTimer.current = setTimeout(() => setShowNumber(false), 2200);
  }, []);
  useEffect(() => {
    if (on) flash();
    return () => clearTimeout(numberTimer.current);
  }, [channel.id, catalog.id, on, flash]);

  // Timers only wake the tuner. The wall clock determines the frame even after sleep.
  useEffect(() => {
    if (!on || guideOn) return;
    const delay = Math.max(5, Math.min(30_000, live.endsAtMs - Date.now() + 2));
    const timer = setTimeout(refresh, delay);
    return () => clearTimeout(timer);
  }, [now, on, guideOn, live.endsAtMs, refresh]);
  useEffect(() => {
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("fullscreenchange", changed);
      clearTimeout(digitTimer.current);
    };
  }, [refresh]);

  const select = useCallback((st: Channel) => {
    setSelection({library: catalog.id, id: st.id});
    savePreference("channel." + catalog.id, st.id);
    flash();
    refresh();
  }, [catalog.id, flash, refresh]);
  const tune = useCallback((step: number) => {
    const index = dial.indexOf(channel);
    select(dial[(index + step + dial.length) % dial.length]);
  }, [dial, channel, select]);
  function power(value: boolean) {
    setOn(value);
    savePreference("power", value ? "on" : "off");
    if (!value) { setMenuOpen(false); lib.closeBrowser(); }
    refresh();
  }
  const mute = useCallback(() => {
    setMuted(value => { savePreference("muted", String(!value)); return !value; });
  }, []);
  function adjustVolume(value: number) {
    setVolume(value);
    setMuted(value === 0);
    savePreference("volume", String(value));
    savePreference("muted", String(value === 0));
  }
  const fullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (room.current?.requestFullscreen) await room.current.requestFullscreen();
      else setMessage("Full screen is unavailable in this browser.");
    } catch { setMessage("The browser could not enter full screen."); }
  }, []);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    room.current?.querySelector<HTMLButtonElement>("[aria-label='Television menu']")?.focus();
  }, []);
  function closeFolder() {
    lib.closeBrowser();
    room.current?.querySelector<HTMLButtonElement>("[aria-label='Open folder']")?.focus();
  }
  async function removeYouTube() {
    try {
      await youtube.remove(station.id);
      select(catalog.stations.find(st => st.id !== station.id)!);
      closeMenu();
    } catch { setMessage("Could not remove this station from browser storage."); }
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (lib.browsing) closeFolder();
        else if (menuOpen) closeMenu();
        return;
      }
      if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.matches("select, textarea, input:not([type=range], [type=checkbox])"))) return;
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (!e.repeat) void fullscreen();
        return;
      }
      if (lib.browsing || menuOpen || target instanceof HTMLInputElement) return;
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)) {
        e.preventDefault(); tune(e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key.toLowerCase() === "m") mute();
      else if (e.key.toLowerCase() === "i") flash();
      else if (/^\d$/.test(e.key)) {
        digits.current += e.key;
        clearTimeout(digitTimer.current);
        digitTimer.current = setTimeout(() => {
          const st = dial.find(s => s.number === Number(digits.current));
          digits.current = "";
          if (st) select(st);
        }, 480);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [lib.browsing, menuOpen, closeMenu, dial, select, tune, fullscreen, flash, mute]);

  const notice = on && !lib.browsing && (lib.busy || lib.notice || message) && <div className="screen-notice" role="status">
    <span>{lib.busy || lib.notice || message}</span>
    {!lib.busy && <button aria-label="Dismiss message" onClick={() => {lib.clearNotice(); setMessage("");}}><X size={16}/></button>}
  </div>;
  return <main ref={room} className="television-room" aria-label="Rabbit Ears television">
    <Cabinet number={channel.number} on={on} muted={muted} volume={volume} tune={tune}
      power={() => power(!on)} mute={mute} setVolume={adjustVolume}
      openFolder={() => {setMenuOpen(false); power(true); void lib.choose();}}
      menuOpen={menuOpen} menu={() => {lib.closeBrowser(); if (menuOpen) closeMenu(); else {power(true); setMenuOpen(true);}}}>
      <div className="screen-wrap" onDoubleClick={e => {
        if (e.target instanceof HTMLVideoElement) void fullscreen();
      }}>
        {guideOn && (on ? <TvGuide catalog={catalog} files={source.files} now={now} refresh={refresh} tune={select}
          connected={source.connected} reconnect={() => void lib.reconnect()} muted={muted} volume={volume}
          scanlines={scanlines} active={!menuOpen && !lib.browsing}/> : <div className="glass" data-testid="screen"/>)}
        {!guideOn && (station.youtube ? (on && !menuOpen && !lib.browsing
          ? <YouTubeScreen key={station.id} station={station} media={catalog.media} muted={muted} volume={volume}/>
          : <div className="glass" data-testid="screen"/>)
        : <LiveScreen station={station} media={media} file={source.files.get(media.id)} sourceStartMs={live.sourceStartMs}
          muted={muted} volume={volume} on={on} connected={source.connected}
          scanlines={scanlines} showNumber={showNumber && !menuOpen && !lib.browsing} refresh={refresh} reconnect={() => void lib.reconnect()}/>)}
        {lib.browsing && <FolderPicker initialPath={source.diskPath} close={closeFolder} select={path => {
          closeFolder(); void lib.fromDisk(path);
        }}/>}
        {menuOpen && <TvMenu station={guideOn ? undefined : station} dial={dial} catalog={catalog} now={now} scanlines={scanlines} full={full} hasFolder={!!source.folderId} close={closeMenu}
          addYouTube={youtube.add} removeYouTube={() => void removeYouTube()}
          select={st => {select(st); closeMenu();}} changeBreaks={settings => {lib.changeBreaks(station.id, settings); refresh();}}
          setIntervalForAll={interval => {lib.setIntervalForAll(interval); refresh();}}
          changeScanlines={value => {setScanlines(value); savePreference("scanlines", value ? "on" : "off");}}
          fullscreen={() => {closeMenu(); void fullscreen();}} samples={() => {closeMenu(); void lib.useSamples();}}
          openVideos={() => {closeMenu(); void lib.reconnect();}} />}
        {(guideOn || !station.youtube) && notice}
      </div>
      {!guideOn && station.youtube && notice}
    </Cabinet>
  </main>;
}
