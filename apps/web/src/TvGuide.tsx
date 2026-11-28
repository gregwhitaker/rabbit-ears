import {useEffect, useMemo, useRef, useState, type KeyboardEvent} from "react";
import {getGuideListing} from "@rabbit-ears/schedule";
import {stationNumber, type Catalog, type Station} from "./catalog";
import type {LocalMedia} from "./folder";
import {LiveScreen} from "./LiveScreen";
import "@fontsource/barlow-condensed/latin-700.css";
import "./guide.css";

interface Props {
  catalog: Catalog;
  files: Map<string, LocalMedia>;
  now: number;
  refresh: () => void;
  tune: (station: Station) => void;
  connected: boolean;
  reconnect: () => void;
  muted: boolean;
  volume: number;
  scanlines: boolean;
  active: boolean;
}

const airtime = new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit"});
const weekday = new Intl.DateTimeFormat("en-US", {weekday: "long"});
const clock = new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit", second: "2-digit"});
const listingHoldMs = 8500;

function GuideClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time className="guide-clock" dateTime={new Date(now).toISOString()}>
    {clock.format(now).split(/\s/)[0]}
  </time>;
}

export function TvGuide({catalog, files, now, refresh, tune, connected, reconnect, muted, volume, scanlines, active}: Props) {
  const screen = useRef<HTMLElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const touchHoldUntil = useRef(0);
  const [featuredId, setFeaturedId] = useState<string>();
  const listings = useMemo(() => catalog.stations.map(station => ({
    station, ...getGuideListing(station.timeline, now)
  })), [catalog.stations, now]);
  const featuredIndex = Math.max(0, listings.findIndex(row => row.station.id === featuredId));
  const featured = listings[featuredIndex];
  const program = catalog.media[featured.live.segment.mediaId];

  useEffect(() => { screen.current?.focus({preventScroll: true}); }, []);

  // A change on any station can affect the board. Only the featured station needs a player.
  useEffect(() => {
    if (!active || document.hidden) return;
    const boundary = listings.reduce((at, row) => Math.min(at, row.live.endsAtMs), now + 30_000);
    const timer = setTimeout(refresh, Math.max(5, boundary - Date.now() + 2));
    return () => clearTimeout(timer);
  }, [active, listings, now, refresh]);

  useEffect(() => {
    if (!active || catalog.stations.length < 2) return;
    const timer = setInterval(() => {
      const list = rows.current;
      if (!list || document.hidden || Date.now() < touchHoldUntil.current || list.matches(":hover, :active, :focus-within") ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const index = (featuredIndex + 1) % catalog.stations.length;
      setFeaturedId(catalog.stations[index].id);
      const row = list.children[index] as HTMLElement;
      list.scrollTo({top: row.offsetTop, behavior: index === 0 ? "instant" : "smooth"});
    }, listingHoldMs);
    return () => clearInterval(timer);
  }, [active, catalog.stations, featuredIndex]);

  function browse(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target === screen.current && event.key === "Enter") {
      event.preventDefault();
      tune(featured.station);
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const index = (featuredIndex + step + listings.length) % listings.length;
    (rows.current?.children[index] as HTMLButtonElement | undefined)?.focus();
  }

  return <section ref={screen} className={"glass lit guide-screen" + (scanlines ? " scanlines" : "")}
    aria-label="TV Guide" tabIndex={-1} onKeyDown={browse} inert={!active}>
    <div className="guide-feature">
      <div className="guide-promo">
        <span className="guide-network">{featured.station.name}</span>
        <strong className="guide-program">“{program.title}”</strong>
        <span>{weekday.format(now)}</span>
        <span>Channel {stationNumber(featured.station.number)}</span>
      </div>
      <div className="guide-preview">
        {featured.station.youtube
          ? <button className="guide-testcard" onClick={() => tune(featured.station)}>Watch channel {stationNumber(featured.station.number)}</button>
          : <LiveScreen key={featured.station.id} station={featured.station} media={program} file={files.get(program.id)}
            sourceStartMs={featured.live.sourceStartMs} muted={muted} volume={volume} on connected={connected}
            scanlines={false} showNumber={false} refresh={refresh} reconnect={reconnect}/>}
        <h1 className="guide-bug">TV GUIDE</h1>
      </div>
    </div>
    <div className="guide-band">
      <GuideClock/><span>Now Showing</span><span>Up Next</span>
    </div>
    <div className="guide-listings" ref={rows} onTouchEnd={() => { touchHoldUntil.current = Date.now() + listingHoldMs; }}>
      {listings.map(({station, live, next, nextAtMs}) => {
        const number = stationNumber(station.number);
        const currentTitle = catalog.media[live.segment.mediaId].title;
        const nextTitle = catalog.media[next.segment.mediaId].title;
        const commercial = live.segment.kind === "commercial";
        const encore = !commercial && live.segment.mediaId === next.segment.mediaId;
        const time = airtime.format(nextAtMs);
        return <button type="button" key={station.id}
          className={"guide-row" + (station.id === featured.station.id ? " featured" : "")}
          onFocus={() => setFeaturedId(station.id)}
          onPointerEnter={e => { if (e.pointerType === "mouse") setFeaturedId(station.id); }}
          onClick={() => tune(station)}
          aria-label={`Tune to channel ${number}, ${station.name}. Now showing ${commercial ? "commercial " : ""}${currentTitle}. ${nextTitle} ${next.sourceTimeMs > 0 ? "resumes" : "starts"} at ${time}.`}>
          <span className="guide-station"><b>{number}</b><span>{station.name}</span></span>
          <span className="guide-slot guide-current"><strong>{currentTitle}</strong>{commercial && <small>Commercial break</small>}</span>
          <span className="guide-slot guide-next"><strong>{nextTitle}</strong>
            <small>{next.sourceTimeMs > 0 ? "Resumes " : encore ? "Encore " : ""}<time dateTime={new Date(nextAtMs).toISOString()}>{time}</time></small></span>
        </button>;
      })}
    </div>
  </section>;
}
