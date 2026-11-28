import {useEffect, useRef, useState} from "react";
import {X} from "lucide-react";
import {breakIntervals, type BreakInterval, type BreakMode} from "@rabbit-ears/schedule";
import {stationNumber, type BreakSettings, type Catalog, type Station} from "./catalog";

interface Props {
  station: Station; catalog: Catalog; now: number; scanlines: boolean; full: boolean; hasFolder: boolean;
  close: () => void; select: (station: Station) => void; changeBreaks: (settings: Partial<BreakSettings>) => void;
  setIntervalForAll: (interval: BreakInterval) => void;
  changeScanlines: (value: boolean) => void; fullscreen: () => void; samples: () => void; openVideos: () => void;
}
const modes: [BreakMode, string][] = [
  ["mixed", "Mixed decades"], [1970, "1970s"], [1980, "1980s"], [1990, "1990s"], ["off", "Off"]
];

function intervalLabel(interval: BreakInterval) {
  if (interval === "auto") return "Automatic (20 min+)";
  if (interval < 60) return `Every ${interval} seconds`;
  return interval === 60 ? "Every minute" : `Every ${interval / 60} minutes`;
}

export function TvMenu({station, catalog, now, scanlines, full, hasFolder, close, select, changeBreaks, setIntervalForAll,
  changeScanlines, fullscreen, samples, openVideos}: Props) {
  const [credits, setCredits] = useState(false);
  const [appliedToAll, setAppliedToAll] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  const ids = [...new Set([...catalog.stations.flatMap(st => st.programIds), ...catalog.adIds])];
  const pendingAt = station.timeline.pendingAtMs ?? station.timeline.pending?.epochMs;
  const interval = station.breakInterval ?? "auto";
  return <section role="dialog" aria-label={credits ? "Media credits" : "Television menu"} className="screen-menu">
    <div className="menu-head"><h1>{credits ? "Media credits" : "Television menu"}</h1>
      <button ref={closeButton} onClick={close} aria-label="Close menu"><X size={19}/></button></div>
    {credits ? <div className="credits-body">
      <button className="menu-link" onClick={() => setCredits(false)}>Back to menu</button>
      {ids.map(id => catalog.media[id]).filter(m => m.credit).map(item => <article key={item.id}>
        <h2>{item.title}{item.decade ? " · " + item.decade + "s" : ""}</h2>
        <p>{item.credit}</p>
        <p>{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">Source</a>}
          {item.licenseUrl ? <a href={item.licenseUrl} target="_blank" rel="noreferrer">{item.license}</a> : item.license}</p>
        {item.edits && <small>{item.edits}</small>}
      </article>)}
    </div> : <>
      <label className="menu-field"><span>Channel</span><select value={station.id} onChange={e => {
        const choice = catalog.stations.find(st => st.id === e.target.value);
        if (choice) select(choice);
      }}>{catalog.stations.map(st => <option value={st.id} key={st.id}>{stationNumber(st.number)} · {st.name}</option>)}</select></label>
      <label className="menu-field"><span>Commercials</span><select value={String(station.mode)} onChange={e => {
        const choice = modes.find(([value]) => String(value) === e.target.value);
        if (choice) changeBreaks({mode: choice[0]});
      }}>{modes.map(([mode, name]) => <option key={mode} value={String(mode)}>{name}</option>)}</select></label>
      <div className="interval-control">
        <label className="menu-field"><span>Break interval</span><select value={interval}
          title="Intervals count program playback time. A video's cue file sets its own break times."
          onChange={e => {
            const choice = breakIntervals.find(value => String(value) === e.target.value);
            if (choice !== undefined) { setAppliedToAll(false); changeBreaks({breakInterval: choice}); }
          }}>
          {breakIntervals.map(value => <option key={value} value={value}>{intervalLabel(value)}</option>)}
        </select></label>
        <button className="menu-link" aria-live="polite" onClick={() => {
          setIntervalForAll(interval); setAppliedToAll(true);
        }}>{appliedToAll && catalog.allChannelInterval?.interval === interval ? "Applied to all channels" : "Apply to all channels"}</button>
      </div>
      {pendingAt !== undefined && pendingAt > now && <small className="menu-note">{station.timeline.pendingAtMs !== undefined
        ? "New interval starts after this break." : "New rotation starts with the next program."}</small>}
      <label className="menu-field"><span>Scanlines</span><input type="checkbox" checked={scanlines}
        onChange={e => changeScanlines(e.target.checked)}/></label>
      <div className="menu-links">
        <button onClick={fullscreen}>{full ? "Leave full screen" : "Full screen"}</button>
        <button onClick={() => setCredits(true)}>Media credits</button>
        <button onClick={openVideos}>{hasFolder ? "Rescan folder" : "My video channels"}</button>
        {hasFolder && <button onClick={samples}>Sample channels</button>}
      </div>
      {catalog.issues.length > 0 && <details><summary>Files needing attention ({catalog.issues.length})</summary>
        <ul>{catalog.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
    </>}
  </section>;
}
