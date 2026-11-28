import {useCallback, useEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {activeSchedule, getOnAir} from "@rabbit-ears/schedule";
import {Cabinet} from "./Cabinet";
import {ChannelInfo} from "./ChannelInfo";
import {BrowserFolderPicker, FolderPicker} from "./FolderPicker";
import {LiveScreen} from "./LiveScreen";
import {YouTubeScreen} from "./YouTubeScreen";
import {WeatherScreen} from "./WeatherScreen";
import {TvMenu} from "./TvMenu";
import {TvGuide} from "./TvGuide";
import {useLibrary} from "./useLibrary";
import {useYouTubeStations} from "./useYouTubeStations";
import {parseYouTubePictureSize} from "./youtube";
import {preference, savePreference} from "./storage";
import {guideChannel, type Channel} from "./catalog";
import {readWeatherPlace} from "./weather";
import {weatherStation, withWeatherStation} from "./weatherStation";

const pictureCollapseMs = 160;
const powerEffectMs = 540;
const rememberStationMs = 1000;
const quickReturnMs = 15_000;
const tubeTiming = {
  "--crt-collapse-time": pictureCollapseMs + "ms",
  "--crt-power-time": powerEffectMs + "ms"
} as CSSProperties;

export function App() {
  const lib = useLibrary();
  const {source} = lib;
  const youtube = useYouTubeStations(source.catalog);
  const catalog = useMemo(() => withWeatherStation(youtube.catalog), [youtube.catalog]);
  const [selection, setSelection] = useState({library: catalog.id, id: preference("channel." + catalog.id), dialStep: 0});
  const stationId = selection.library === catalog.id ? selection.id : preference("channel." + catalog.id);
  const station = catalog.stations.find(st => st.id === stationId) ?? catalog.stations[0];
  const guideOn = stationId === guideChannel.id;
  const channel = guideOn ? guideChannel : station;
  const dialStep = selection.library === catalog.id && selection.id === channel.id ? selection.dialStep : 0;
  const weatherOn = channel.id === weatherStation.id;
  const dial = useMemo(() => [guideChannel, ...catalog.stations].sort((a, b) => a.number - b.number), [catalog.stations]);
  const dialIndex = dial.indexOf(channel);
  const previous = dial[(dialIndex + dial.length - 1) % dial.length];
  const next = dial[(dialIndex + 1) % dial.length];
  const youtubeStation = !guideOn && station.youtube ? station : undefined;
  const tunedYouTubeId = youtubeStation?.id;
  const [recentYouTubeId, setRecentYouTubeId] = useState<string>();
  const youtubeTuners = catalog.stations.filter(st => st.youtube && (st.id === channel.id ||
    (!st.youtube.unavailable && (st.id === previous.id || st.id === next.id || st.id === recentYouTubeId))));
  const [now, setNow] = useState(Date.now);
  const refresh = useCallback(() => setNow(Date.now()), []);
  const live = getOnAir(activeSchedule(station.timeline, now), now);
  const media = catalog.media[live.segment.mediaId];

  const [on, setOn] = useState(() => preference("power") !== "off");
  const [powerEffect, setPowerEffect] = useState<"on" | "off">();
  const [picture, setPicture] = useState({mounted: on, cycle: 0});
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [muted, setMuted] = useState(preference("muted") !== "false");
  const [volume, setVolume] = useState(() => {
    const value = Number(preference("volume") ?? "0.65");
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.65;
  });
  const [scanlines, setScanlines] = useState(preference("scanlines") !== "off");
  const [weatherPlace, setWeatherPlace] = useState(readWeatherPlace);
  const [youtubePicture, setYouTubePicture] = useState(() => parseYouTubePictureSize(preference("youtubePicture")));
  const [menuChannelId, setMenuChannelId] = useState<string>();
  const menuChannel = menuChannelId === undefined ? undefined : dial.find(st => st.id === menuChannelId) ?? channel;
  const menuOpen = menuChannel !== undefined;
  const watching = !menuOpen && !lib.browsing;
  const menuStation = menuChannel && catalog.stations.find(st => st.id === menuChannel.id);
  const menuLive = menuStation && getOnAir(activeSchedule(menuStation.timeline, now), now);
  const nextSegmentEnd = Math.min(guideOn ? Infinity : live.endsAtMs, menuLive?.endsAtMs ?? Infinity);
  const [showNumber, setShowNumber] = useState(false);
  const [controlError, setControlError] = useState("");
  const [full, setFull] = useState(false);
  const room = useRef<HTMLElement>(null);
  const numberTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const digitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const digits = useRef("");

  // Keep one recently watched station muted while the viewer clicks through the dial.
  useEffect(() => {
    if (!watching || !on) { setRecentYouTubeId(undefined); return; }
    const timer = setTimeout(() => setRecentYouTubeId(tunedYouTubeId), tunedYouTubeId ? rememberStationMs : quickReturnMs);
    return () => clearTimeout(timer);
  }, [tunedYouTubeId, watching, on]);

  const flash = useCallback(() => {
    clearTimeout(numberTimer.current);
    setShowNumber(true);
    numberTimer.current = setTimeout(() => setShowNumber(false), 2200);
  }, []);
  useEffect(() => {
    if (on) flash();
    return () => clearTimeout(numberTimer.current);
  }, [channel.id, catalog.id, on, flash]);
  useEffect(() => {
    if (!powerEffect) return;
    const timer = setTimeout(() => setPowerEffect(undefined), powerEffectMs);
    return () => clearTimeout(timer);
  }, [powerEffect]);

  // Timers only wake the tuner. The wall clock determines the frame even after sleep.
  useEffect(() => {
    if (!on || !Number.isFinite(nextSegmentEnd)) return;
    const delay = Math.max(5, Math.min(30_000, nextSegmentEnd - Date.now() + 2));
    const timer = setTimeout(refresh, delay);
    return () => clearTimeout(timer);
  }, [now, on, nextSegmentEnd, refresh]);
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
      clearTimeout(collapseTimer.current);
    };
  }, [refresh]);

  const select = useCallback((st: Channel, dialStep = 0) => {
    setSelection({library: catalog.id, id: st.id, dialStep});
    savePreference("channel." + catalog.id, st.id);
    flash();
    refresh();
  }, [catalog.id, flash, refresh]);
  const tune = useCallback((step: number) => {
    const target = dial[(dialIndex + step + dial.length) % dial.length];
    select(target, step);
    if (menuOpen) setMenuChannelId(target.id);
  }, [dial, dialIndex, menuOpen, select]);
  function power(value: boolean) {
    refresh();
    if (value === on) return;
    clearTimeout(collapseTimer.current);
    const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const position = value ? "on" : "off";
    setOn(value);
    setPowerEffect(animate ? position : undefined);
    savePreference("power", position);

    function closePanels() { setMenuChannelId(undefined); lib.closeBrowser(); }
    if (value) {
      if (picture.mounted) closePanels();
      setPicture({mounted: true, cycle: picture.cycle + 1});
    } else {
      // Keep the last picture on the glass just long enough for the raster to collapse.
      const extinguish = () => {
        setPicture({mounted: false, cycle: picture.cycle});
        closePanels();
      };
      if (animate) collapseTimer.current = setTimeout(extinguish, pictureCollapseMs);
      else extinguish();
    }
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
    setControlError("");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (room.current?.requestFullscreen) await room.current.requestFullscreen();
      else setControlError("Full screen is unavailable in this browser.");
    } catch { setControlError("The browser could not enter full screen."); }
  }, []);
  const closeMenu = useCallback(() => {
    setControlError("");
    setMenuChannelId(undefined);
    room.current?.querySelector<HTMLButtonElement>("[aria-label='Television menu']")?.focus();
  }, []);
  function closeFolder() {
    lib.closeBrowser();
    room.current?.querySelector<HTMLButtonElement>("[aria-label='Open folder']")?.focus();
  }
  async function removeYouTube(id: string) {
    try {
      await youtube.remove(id);
      if (id === channel.id) {
        select(catalog.stations.find(st => st.id !== id)!);
        closeMenu();
      }
    } catch { setControlError("Could not remove this station from browser storage."); }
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

  const screenMuted = muted || !on;
  return <main ref={room} className="television-room" aria-label="Rabbit Ears television">
    {lib.fileInput && <input ref={lib.fileInput} type="file" webkitdirectory="" multiple hidden aria-label="Video folder"
      onChange={event => {
        const input = event.currentTarget;
        if (input.files) void lib.fromFiles(input.files);
        input.value = "";
      }}/>}
    <Cabinet number={channel.number} dialStep={dialStep} on={on} muted={muted} volume={volume} tune={tune}
      power={() => power(!on)} mute={mute} setVolume={adjustVolume}
      openFolder={() => {setMenuChannelId(undefined); power(true); void lib.choose();}}
      menuOpen={on && menuOpen} menu={() => {lib.closeBrowser(); if (on && menuOpen) closeMenu(); else {power(true); setMenuChannelId(channel.id);}}}>
      <div className="screen-wrap" data-power={powerEffect} style={tubeTiming} onDoubleClick={e => {
        if (e.target instanceof HTMLVideoElement) void fullscreen();
      }}>
        {picture.mounted ? <div className="crt-picture" key={picture.cycle} inert={!on}>
          {guideOn && <TvGuide catalog={catalog} files={source.files} now={now} refresh={refresh} tune={select}
            connected={source.connected} reconnect={() => void lib.reconnect()} muted={screenMuted} volume={volume}
            scanlines={scanlines} active={watching}/>}
          {watching && youtubeTuners.map(st => <YouTubeScreen key={st.id} station={st} selected={st.id === channel.id} media={catalog.media}
            scheduledProgram={media} showNumber={showNumber}
            muted={screenMuted} volume={volume} scanlines={scanlines} pictureSize={youtubePicture}/>)}
          {!watching && (weatherOn || youtubeStation) && <div className="glass" data-testid="screen"/>}
          {weatherOn && watching && <WeatherScreen savedPlace={weatherPlace} program={media} muted={screenMuted} volume={volume}
            scanlines={scanlines} chooseCity={() => setMenuChannelId(weatherStation.id)}/>}
          {(weatherOn || guideOn) && watching && showNumber && <ChannelInfo station={channel} program={weatherOn ? media : undefined}/>}
          {!guideOn && !weatherOn && !youtubeStation && <LiveScreen station={station} media={media} file={source.files.get(media.id)} sourceStartMs={live.sourceStartMs}
            muted={screenMuted} volume={volume} on connected={source.connected}
            scanlines={scanlines} showNumber={showNumber && watching} refresh={refresh} reconnect={() => void lib.reconnect()}/>}
          {lib.browsing === "files" && <BrowserFolderPicker close={closeFolder} error={lib.error} choose={() => lib.fileInput?.current?.click()}/>}
          {lib.browsing === "disk" && <FolderPicker initialPath={source.diskPath} close={closeFolder} select={path => {
            closeFolder(); void lib.fromDisk(path);
          }}/>}
          {menuChannel && <TvMenu station={menuStation} program={menuLive && catalog.media[menuLive.segment.mediaId]}
            tuned={menuChannel.id === channel.id} chooseChannel={id => {setMenuChannelId(id); refresh();}}
            dial={dial} catalog={catalog} now={now} scanlines={scanlines} full={full} hasFolder={!!source.folderId} close={closeMenu}
            errors={[lib.error, controlError]} addYouTube={youtube.add} removeYouTube={() => void removeYouTube(menuChannel.id)}
            weatherPlace={weatherPlace} changeWeatherPlace={place => {
              setWeatherPlace(place); savePreference("weather-place", JSON.stringify(place));
              if (weatherOn) closeMenu();
            }}
            youtubePicture={youtubePicture} changeYouTubePicture={value => {setYouTubePicture(value); savePreference("youtubePicture", value);}}
            watch={st => {select(st); closeMenu();}} changeBreaks={settings => {lib.changeBreaks(menuChannel.id, settings); refresh();}}
            setIntervalForAll={interval => {lib.setIntervalForAll(interval); refresh();}}
            changeScanlines={value => {setScanlines(value); savePreference("scanlines", value ? "on" : "off");}}
            fullscreen={() => {closeMenu(); void fullscreen();}} samples={() => {closeMenu(); void lib.useSamples();}}
            openVideos={() => {closeMenu(); void lib.reconnect();}} />}
        </div> : <div className="glass" data-testid="screen"/>}
      </div>
    </Cabinet>
  </main>;
}
