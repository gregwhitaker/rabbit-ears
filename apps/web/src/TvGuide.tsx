import {useEffect, useMemo, useRef, useState, type KeyboardEvent} from "react";
import {getGuideListing} from "@rabbit-ears/schedule";
import {stationNumber, type Catalog, type Station} from "./catalog";
import type {LocalMedia} from "./folder";
import {LiveScreen} from "./LiveScreen";
import {weatherStation} from "./weatherStation";
import {WeatherSymbol} from "./WeatherSymbol";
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
const msPerRow = 6500;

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
  const holdUntil = useRef(0);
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
    const list = rows.current;
    const repeat = list?.querySelector<HTMLElement>(".guide-repeat > .guide-row");
    if (!active || !list || !repeat) return;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>("button.guide-row"));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previousTime: number | undefined;
    let position = list.scrollTop;
    let leading = -1;

    const roll = (time: number) => {
      const elapsed = time - (previousTime ?? time);
      previousTime = time;
      if (Date.now() < holdUntil.current || list.contains(document.activeElement)) {
        position = list.scrollTop;
        leading = -1;
      } else if (repeat.offsetTop > 0) {
        // Keep subpixel progress even when the browser rounds scrollTop to whole pixels.
        const speed = buttons[0].offsetHeight / msPerRow;
        position = (position + elapsed * speed) % repeat.offsetTop;
        list.scrollTop = position;
        let index = Math.max(0, leading);
        if (position < buttons[index].offsetTop) index = 0;
        while (index + 1 < buttons.length && buttons[index + 1].offsetTop <= position) index++;
        if (index !== leading) {
          leading = index;
          setFeaturedId(catalog.stations[index].id);
        }
      }
      frame = requestAnimationFrame(roll);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      previousTime = undefined;
      position = list.scrollTop;
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(roll);
    };
    restart();
    motion.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [active, catalog.stations]);

  function browse(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && rows.current?.contains(document.activeElement)) {
      holdUntil.current = 0;
      screen.current?.focus({preventScroll: true});
      return;
    }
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

  function renderRow(index: number, copy = false) {
    const stationIndex = index % listings.length;
    const {station, live, next, nextAtMs} = listings[stationIndex];
    const number = stationNumber(station.number);
    const currentTitle = catalog.media[live.segment.mediaId].title;
    const nextTitle = catalog.media[next.segment.mediaId].title;
    const commercial = live.segment.kind === "commercial";
    const encore = !commercial && live.segment.mediaId === next.segment.mediaId;
    const time = airtime.format(nextAtMs);
    const Row = copy ? "div" : "button";
    return <Row type={copy ? undefined : "button"} key={copy ? index : station.id}
      className={"guide-row" + (stationIndex % 3 === 0 ? " blue" : "") +
        (station.id === featured.station.id ? " featured" : "")}
      onFocus={() => setFeaturedId(station.id)}
      onPointerMove={event => {
        if (event.pointerType === "mouse" && (event.movementX || event.movementY)) {
          holdForReading();
          setFeaturedId(station.id);
        }
      }}
      onClick={() => tune(station)}
      aria-label={copy ? undefined : `Tune to channel ${number}, ${station.name}. Now showing ${commercial ? "commercial " : ""}${currentTitle}. ${nextTitle} ${next.sourceTimeMs > 0 ? "resumes" : "starts"} at ${time}.`}>
      <span className="guide-station"><b>{number}</b><span>{station.name}</span></span>
      <span className="guide-slot guide-current"><strong>{currentTitle}</strong>{commercial && <small>Commercial break</small>}</span>
      <span className="guide-slot guide-next"><strong>{nextTitle}</strong>
        <small>{next.sourceTimeMs > 0 ? "Resumes " : encore ? "Encore " : ""}<time dateTime={new Date(nextAtMs).toISOString()}>{time}</time></small></span>
    </Row>;
  }

  function holdForReading() { holdUntil.current = Date.now() + msPerRow; }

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
        {featured.station.id === weatherStation.id
          ? <button className="weather-preview" aria-label="Watch Retro Weather" onClick={() => tune(featured.station)}>
            <WeatherSymbol symbol="partly"/><strong>Local Forecast</strong></button>
          : featured.station.youtube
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
    <div className="guide-listings" ref={rows} onPointerLeave={event => { if (event.pointerType === "mouse") holdUntil.current = 0; }}
      onWheel={holdForReading} onTouchStart={() => { holdUntil.current = Infinity; }}
      onTouchEnd={holdForReading} onTouchCancel={holdForReading}>
      {listings.map((_, index) => renderRow(index))}
      {listings.length > 1 && <div className="guide-repeat" aria-hidden="true">
        {[0, 1, 2].map(index => renderRow(index, true))}
      </div>}
    </div>
  </section>;
}
