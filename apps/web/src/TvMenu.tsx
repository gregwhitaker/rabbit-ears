import {useEffect, useRef, useState, type SelectHTMLAttributes} from "react";
import {BookOpen, Check, ChevronDown, ChevronRight, ExternalLink, FolderOpen, Layers, ListVideo,
  Maximize, Minimize, Play, RefreshCw, Tv, X, Youtube} from "lucide-react";
import {breakIntervals, type BreakInterval, type BreakMode} from "@rabbit-ears/schedule";
import {guideChannel, stationNumber, type BreakSettings, type Catalog, type Channel, type Media, type Station} from "./catalog";
import {MenuScreen} from "./MenuScreen";
import {YouTubeImport, type YouTubeImportProps} from "./YouTubeImport";
import {parseYouTubePictureSize, type YouTubePictureSize} from "./youtube";
import {WeatherLocation} from "./WeatherLocation";
import {weatherStation} from "./weatherStation";
import type {WeatherPlace} from "./weather";

interface Props {
  errors: string[];
  station?: Station; program?: Media; dial: Channel[]; catalog: Catalog; now: number; scanlines: boolean; full: boolean; hasFolder: boolean;
  tuned: boolean; chooseChannel: (id: string) => void; watch: (channel: Channel) => void;
  close: () => void; changeBreaks: (settings: Partial<BreakSettings>) => void;
  setIntervalForAll: (interval: BreakInterval) => void;
  changeScanlines: (value: boolean) => void; fullscreen: () => void; samples: () => void; openVideos: () => void;
  addYouTube: YouTubeImportProps["add"]; removeYouTube: () => void;
  youtubePicture: YouTubePictureSize; changeYouTubePicture: (size: YouTubePictureSize) => void;
  weatherPlace: WeatherPlace | null; changeWeatherPlace: (place: WeatherPlace | null) => void;
}
const modes: [BreakMode, string][] = [
  ["mixed", "Mixed decades"], [1970, "1970s"], [1980, "1980s"], [1990, "1990s"], ["off", "Off"]
];
const intervalPresets: readonly BreakInterval[] = ["auto", 30, 300, 900, 1800];

function intervalLabel(interval: BreakInterval) {
  if (interval === "auto") return "Automatic (20 min+)";
  if (interval < 60) return `Every ${interval} seconds`;
  return interval === 60 ? "Every minute" : `Every ${interval / 60} minutes`;
}

function MenuSelect({label, children, ...props}: SelectHTMLAttributes<HTMLSelectElement> & {label: string}) {
  return <label className="menu-field">
    <span>{label}</span>
    <span className="menu-select"><select {...props}>{children}</select><ChevronDown aria-hidden="true"/></span>
  </label>;
}

function MediaCredits({catalog}: {catalog: Catalog}) {
  const ids = [...new Set([...catalog.stations.flatMap(st => st.programIds), ...catalog.adIds])];
  return <>
    <article><h2>Retro Weather</h2>
      <p>Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>.
        City search from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>.
        {" "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
      <p>Device location names from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
        {" via "}<a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a>.</p>
      <p>Inspired by <a href="https://weather.com/retro/" target="_blank" rel="noreferrer">The Weather Channel’s RetroCast</a>.</p>
    </article>
    <article><h2>Weather soundtrack</h2>
      <p><a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300011" target="_blank" rel="noreferrer">Local Forecast - Slower</a>
        {" and "}<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100806" target="_blank" rel="noreferrer">Airport Lounge</a> by Kevin MacLeod (incompetech.com).</p>
      <p>Sequenced and re-encoded for broadcast. <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
    </article>
    {ids.map(id => catalog.media[id]).filter(m => m.credit).map(item => <article key={item.id}>
      <h2>{item.title}{item.decade ? " · " + item.decade + "s" : ""}</h2>
      <p>{item.credit}</p>
      <p className="credit-sources">{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">Source</a>}
        {item.licenseUrl ? <a href={item.licenseUrl} target="_blank" rel="noreferrer">{item.license}</a> : item.license}</p>
      {item.edits && <small>{item.edits}</small>}
    </article>)}
  </>;
}

const pageTitles = {home: "Television menu", credits: "Media credits", youtube: "Add YouTube channel"};
type MenuPage = keyof typeof pageTitles;

export function TvMenu({station, program, dial, catalog, now, scanlines, full, hasFolder, errors, close, tuned, chooseChannel, watch, changeBreaks, setIntervalForAll,
  changeScanlines, fullscreen, samples, openVideos, addYouTube, removeYouTube, youtubePicture, changeYouTubePicture,
  weatherPlace, changeWeatherPlace}: Props) {
  const [page, setPage] = useState<MenuPage>("home");
  const [appliedToAll, setAppliedToAll] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const creditsButton = useRef<HTMLButtonElement>(null);
  const previousPage = useRef(page);
  useEffect(() => {
    if (page === "home") {
      if (previousPage.current === "youtube") addButton.current?.focus();
      if (previousPage.current === "credits") creditsButton.current?.focus();
    }
    previousPage.current = page;
  }, [page]);

  const channel = station ?? guideChannel;
  const pendingAt = station?.timeline.pendingAtMs ?? station?.timeline.pending?.epochMs;
  const interval = station?.breakInterval ?? "auto";
  const intervalOptions = breakIntervals.filter(value => value === interval || intervalPresets.includes(value));
  const applied = appliedToAll && catalog.allChannelInterval?.interval === interval;
  const back = () => setPage("home");
  return <MenuScreen title={pageTitles[page]} icon={Tv} close={close} back={page === "home" ? undefined : back} bodyClass={"menu-" + page}>
    {page === "credits" ? <MediaCredits catalog={catalog}/>
    : page === "youtube" ? <YouTubeImport add={addYouTube} select={watch} back={back}/>
    : <>
      {errors.filter(Boolean).map(error => <p className="menu-error" role="alert" key={error}>{error}</p>)}
      <div>
        <label className="channel-picker">
          {program?.poster && <img className="channel-art" src={program.poster} alt=""/>}
          <span className="channel-readout" aria-hidden="true"><small>Channel</small><b>{stationNumber(channel.number)}</b></span>
          <span className="channel-caption"><strong>{channel.name}</strong>
            {program && program.title !== channel.name && <span>{program.title}</span>}
          </span>
          <ChevronDown className="channel-chevron" aria-hidden="true"/>
          <select aria-label="Channel" value={channel.id} onChange={e => {
            setAppliedToAll(false);
            chooseChannel(e.target.value);
          }}>{dial.map(st => <option value={st.id} key={st.id}>{stationNumber(st.number)} · {st.name}</option>)}</select>
        </label>
        {!tuned && <button className="menu-text-button" onClick={() => watch(channel)}>
          <Play aria-hidden="true"/>Watch channel {stationNumber(channel.number)}
        </button>}
      </div>
      <div className="menu-columns">
        {station && <section className="menu-group">
          <h2>{station.id === weatherStation.id ? "Forecast location" : "Channel settings"}</h2>
          {station.id === weatherStation.id ? <WeatherLocation place={weatherPlace} choose={changeWeatherPlace}/>
          : station.youtube ? <>
            <MenuSelect label="Picture size" value={youtubePicture} onChange={e => changeYouTubePicture(parseYouTubePictureSize(e.target.value))}>
              <option value="fill">Fill screen</option><option value="zoom">Extra zoom (1.4×)</option><option value="fit">Fit entire video</option>
            </MenuSelect>
            <div className="menu-field"><span>On YouTube</span>
              <a className="program-link" href={program?.youtubeId ? "https://www.youtube.com/watch?v=" + program.youtubeId : station.youtube.url}
                target="_blank" rel="noreferrer">{program?.youtubeId ? program.title : station.name}<ExternalLink aria-hidden="true"/></a>
            </div>
          </> : <>
            <MenuSelect label="Commercials" value={String(station.mode)} onChange={e => {
              const choice = modes.find(([value]) => String(value) === e.target.value);
              if (choice) changeBreaks({mode: choice[0]});
            }}>{modes.map(([mode, name]) => <option key={mode} value={String(mode)}>{name}</option>)}</MenuSelect>
            <div className="interval-control">
              <MenuSelect label="Break interval" value={interval}
                title="Intervals count program playback time. A video's cue file sets its own break times."
                onChange={e => {
                  const choice = intervalOptions.find(value => String(value) === e.target.value);
                  if (choice !== undefined) { setAppliedToAll(false); changeBreaks({breakInterval: choice}); }
                }}>{intervalOptions.map(value => <option key={value} value={value}>{intervalLabel(value)}</option>)}</MenuSelect>
              <button className="menu-text-button" aria-live="polite" onClick={() => {
                setIntervalForAll(interval); setAppliedToAll(true);
              }}>{applied ? <Check aria-hidden="true"/> : <Layers aria-hidden="true"/>}{applied ? "Applied to all channels" : "Apply to all channels"}</button>
            </div>
          </>}
          {pendingAt !== undefined && pendingAt > now && <small className="menu-note">{station.timeline.pendingAtMs !== undefined
            ? "New interval starts after this break." : station.youtube ? "New lineup starts with the next program." : "New rotation starts with the next program."}</small>}
        </section>}
        <section className="menu-group">
          <h2>Channel library</h2>
          <div className="menu-list">
            <button ref={addButton} onClick={() => setPage("youtube")}><Youtube/><span>Add YouTube channel</span><ChevronRight/></button>
            <button onClick={openVideos}>{hasFolder ? <RefreshCw/> : <FolderOpen/>}<span>{hasFolder ? "Rescan folder" : "My video channels"}</span><ChevronRight/></button>
            {hasFolder && <button onClick={samples}><ListVideo/><span>Sample channels</span><ChevronRight/></button>}
            {station?.youtube && <button onClick={removeYouTube}><X/><span>Remove from dial</span></button>}
          </div>
        </section>
      </div>
      {catalog.issues.length > 0 && <details className="menu-issues"><summary>Files needing attention ({catalog.issues.length})</summary>
        <ul>{catalog.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
      <footer className="menu-tools">
        <label className="scanline-switch"><input type="checkbox" checked={scanlines} onChange={e => changeScanlines(e.target.checked)}/>Scanlines</label>
        <button onClick={fullscreen} aria-keyshortcuts="F">{full ? <Minimize/> : <Maximize/>}{full ? "Leave full screen" : "Full screen"}<kbd aria-hidden="true">F</kbd></button>
        <button ref={creditsButton} onClick={() => setPage("credits")}><BookOpen/>Media credits</button>
      </footer>
    </>}
  </MenuScreen>;
}
