import {useEffect, useRef, useState} from "react";
import {X} from "lucide-react";
import {breakIntervals, type BreakInterval, type BreakMode} from "@rabbit-ears/schedule";
import {guideChannel, stationNumber, type BreakSettings, type Catalog, type Channel, type Media, type Station} from "./catalog";
import {YouTubeImport, type YouTubeImportProps} from "./YouTubeImport";
import {parseYouTubePictureSize, type YouTubePictureSize} from "./youtube";
import {WeatherLocation} from "./WeatherLocation";
import {weatherStation} from "./weatherStation";
import type {WeatherPlace} from "./weather";

interface Props {
  errors: string[];
  station?: Station; program: Media; dial: Channel[]; catalog: Catalog; now: number; scanlines: boolean; full: boolean; hasFolder: boolean;
  close: () => void; select: (channel: Channel) => void; changeBreaks: (settings: Partial<BreakSettings>) => void;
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

export function TvMenu({station, program, dial, catalog, now, scanlines, full, hasFolder, errors, close, select, changeBreaks, setIntervalForAll,
  changeScanlines, fullscreen, samples, openVideos, addYouTube, removeYouTube, youtubePicture, changeYouTubePicture,
  weatherPlace, changeWeatherPlace}: Props) {
  const [credits, setCredits] = useState(false);
  const [importing, setImporting] = useState(false);
  const [appliedToAll, setAppliedToAll] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  const ids = [...new Set([...catalog.stations.flatMap(st => st.programIds), ...catalog.adIds])];
  const pendingAt = station?.timeline.pendingAtMs ?? station?.timeline.pending?.epochMs;
  const interval = station?.breakInterval ?? "auto";
  const isWeather = station?.id === weatherStation.id;
  const intervalOptions = breakIntervals.filter(value => value === interval || intervalPresets.includes(value));
  const title = importing ? "Add YouTube channel" : credits ? "Media credits" : "Television menu";
  return <section role="dialog" aria-label={title} className="screen-menu">
    <div className="menu-head"><h1>{title}</h1>
      <button ref={closeButton} onClick={close} aria-label="Close menu"><X size={19}/></button></div>
    {importing ? <YouTubeImport add={addYouTube} select={select} back={() => setImporting(false)}/>
    : credits ? <div className="credits-body">
      <button className="menu-link" onClick={() => setCredits(false)}>Back to menu</button>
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
        <p>{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">Source</a>}
          {item.licenseUrl ? <a href={item.licenseUrl} target="_blank" rel="noreferrer">{item.license}</a> : item.license}</p>
        {item.edits && <small>{item.edits}</small>}
      </article>)}
    </div> : <>
      {errors.filter(Boolean).map(error => <p className="folder-error" role="alert" key={error}>{error}</p>)}
      <label className="menu-field"><span>Channel</span><select value={station?.id ?? guideChannel.id} onChange={e => {
        const choice = dial.find(st => st.id === e.target.value);
        if (choice) select(choice);
      }}>{dial.map(st => <option value={st.id} key={st.id}>{stationNumber(st.number)} · {st.name}</option>)}</select></label>
      <div className="youtube-menu-links"><button className="menu-link" onClick={() => setImporting(true)}>Add YouTube channel</button>
        {station?.youtube && <button className="menu-link" onClick={removeYouTube}>Remove from dial</button>}</div>
      {station?.youtube && <><div className="menu-field"><span>On YouTube</span>
        <a href={program.youtubeId ? "https://www.youtube.com/watch?v=" + program.youtubeId : station.youtube.url}
          target="_blank" rel="noreferrer">{program.youtubeId ? program.title : station.name}</a></div>
        <label className="menu-field"><span>Picture size</span><select value={youtubePicture}
          onChange={e => changeYouTubePicture(parseYouTubePictureSize(e.target.value))}>
          <option value="fill">Fill screen</option><option value="zoom">Extra zoom (1.4×)</option><option value="fit">Fit entire video</option>
        </select></label></>}
      {isWeather && <WeatherLocation place={weatherPlace} choose={changeWeatherPlace}/>}
      {station && !station.youtube && !isWeather && <><label className="menu-field"><span>Commercials</span><select value={String(station.mode)} onChange={e => {
        const choice = modes.find(([value]) => String(value) === e.target.value);
        if (choice) changeBreaks({mode: choice[0]});
      }}>{modes.map(([mode, name]) => <option key={mode} value={String(mode)}>{name}</option>)}</select></label>
      <div className="interval-control">
        <label className="menu-field"><span>Break interval</span><select value={interval}
          title="Intervals count program playback time. A video's cue file sets its own break times."
          onChange={e => {
            const choice = intervalOptions.find(value => String(value) === e.target.value);
            if (choice !== undefined) { setAppliedToAll(false); changeBreaks({breakInterval: choice}); }
          }}>
          {intervalOptions.map(value => <option key={value} value={value}>{intervalLabel(value)}</option>)}
        </select></label>
        <button className="menu-link" aria-live="polite" onClick={() => {
          setIntervalForAll(interval); setAppliedToAll(true);
        }}>{appliedToAll && catalog.allChannelInterval?.interval === interval ? "Applied to all channels" : "Apply to all channels"}</button>
      </div></>}
      {station && pendingAt !== undefined && pendingAt > now && <small className="menu-note">{station.timeline.pendingAtMs !== undefined
        ? "New interval starts after this break." : station.youtube ? "New lineup starts with the next program." : "New rotation starts with the next program."}</small>}
      <label className="menu-field"><span>Scanlines</span><input type="checkbox" checked={scanlines}
        onChange={e => changeScanlines(e.target.checked)}/></label>
      <div className="menu-links">
        <button onClick={fullscreen} aria-keyshortcuts="F">{full ? "Leave full screen" : "Full screen"} <span aria-hidden="true">(F)</span></button>
        <button onClick={() => setCredits(true)}>Media credits</button>
        <button onClick={openVideos}>{hasFolder ? "Rescan folder" : "My video channels"}</button>
        {hasFolder && <button onClick={samples}>Sample channels</button>}
      </div>
      {catalog.issues.length > 0 && <details><summary>Files needing attention ({catalog.issues.length})</summary>
        <ul>{catalog.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
    </>}
  </section>;
}
