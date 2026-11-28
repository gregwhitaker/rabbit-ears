import {useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {atlanta, conditions, localHour, reading, wind, type Forecast, type WeatherPlace} from "./weather";
import {useWeatherForecast} from "./useWeatherForecast";
import {WeatherSymbol} from "./WeatherSymbol";
import type {Media} from "./catalog";
import "./weather.css";

const weekday = new Intl.DateTimeFormat("en-US", {weekday: "long", timeZone: "UTC"});

function WeatherClock({timeZone}: {timeZone: string}) {
  const [now, setNow] = useState(Date.now);
  const formats = useMemo(() => ({
    time: new Intl.DateTimeFormat("en-US", {timeZone, hour: "numeric", minute: "2-digit", second: "2-digit"}),
    date: new Intl.DateTimeFormat("en-US", {timeZone, weekday: "short", month: "short", day: "numeric"})
  }), [timeZone]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time className="weather-clock" dateTime={new Date(now).toISOString()}>
    {formats.time.format(now)}<span>{formats.date.format(now)}</span>
  </time>;
}

function WeatherMusic({volume}: {volume: number}) {
  const audio = useRef<HTMLAudioElement>(null);
  const retry = useRef<() => void>(() => {});
  const [blocked, setBlocked] = useState(false);
  useLayoutEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume]);
  useLayoutEffect(() => {
    const player = audio.current!;
    let active = true;
    function seekLive() {
      if (Number.isFinite(player.duration) && player.duration > 0) player.currentTime = Date.now() / 1000 % player.duration;
    }
    function resume() {
      if (document.hidden) { player.pause(); return; }
      seekLive();
      void player.play().then(() => { if (active) setBlocked(false); }).catch((error: DOMException) => {
        if (active && error.name === "NotAllowedError") setBlocked(true);
      });
    }
    const hide = () => player.pause();
    retry.current = resume;
    player.addEventListener("loadedmetadata", seekLive);
    document.addEventListener("visibilitychange", resume);
    document.addEventListener("freeze", hide);
    document.addEventListener("resume", resume);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", resume);
    resume();
    return () => {
      active = false;
      player.pause();
      player.removeEventListener("loadedmetadata", seekLive);
      document.removeEventListener("visibilitychange", resume);
      document.removeEventListener("freeze", hide);
      document.removeEventListener("resume", resume);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", resume);
    };
  }, []);
  return <>
    <audio ref={audio} loop preload="none" src={import.meta.env.BASE_URL + "weather/forecast-jazz.mp3"} aria-label="Retro Weather jazz"/>
    {blocked && <button className="weather-play screen-action" onClick={() => retry.current()}>Play music</button>}
  </>;
}

function CurrentConditions({current}: {current: Forecast["current"]}) {
  const sky = conditions(current.weather_code, current.is_day === 1);
  return <div className="weather-current">
    <div className="weather-temperature">
      <WeatherSymbol symbol={sky.symbol}/>
      <strong>{reading(current.temperature_2m, "°")}</strong>
      <span>{sky.label}</span>
    </div>
    <dl className="weather-readings">
      <div><dt>Feels like</dt><dd>{reading(current.apparent_temperature, "°")}</dd></div>
      <div><dt>Humidity</dt><dd>{reading(current.relative_humidity_2m, "%")}</dd></div>
      <div><dt>Wind</dt><dd>{wind(current)}</dd></div>
      <div><dt>Barometer</dt><dd>{current.pressure_msl == null ? "—" : (current.pressure_msl * 0.02953).toFixed(2) + " in"}</dd></div>
    </dl>
  </div>;
}

function HourlyForecast({hours}: {hours: Forecast["hours"]}) {
  return <table className="weather-hours"><thead><tr><th>Time</th><th>Sky</th><th>Temp.</th><th>Precip.</th></tr></thead>
    <tbody>{hours.map(hour => {
      const sky = conditions(hour.code, hour.day === 1);
      return <tr key={hour.time}><th scope="row">{localHour(hour.time)}</th>
        <td><span><WeatherSymbol symbol={sky.symbol}/>{sky.label}</span></td>
        <td>{reading(hour.temperature, "°")}</td><td>{reading(hour.rain, "%")}</td></tr>;
    })}</tbody>
  </table>;
}

function ExtendedOutlook({days}: {days: Forecast["days"]}) {
  return <div className="weather-days">{days.map(day => {
    const sky = conditions(day.code);
    return <div className="weather-day" key={day.date}>
      <h3>{weekday.format(new Date(day.date + "T12:00:00Z"))}</h3>
      <WeatherSymbol symbol={sky.symbol}/><strong>{sky.label}</strong>
      <dl><div><dt>Low</dt><dd>{reading(day.low, "°")}</dd></div>
        <div><dt>High</dt><dd>{reading(day.high, "°")}</dd></div></dl>
    </div>;
  })}</div>;
}

interface Props {
  savedPlace: WeatherPlace | null; program: Media; volume: number; muted: boolean; scanlines: boolean; showNumber: boolean;
  chooseCity: () => void;
}

export function WeatherScreen({savedPlace, program, volume, muted, scanlines, showNumber, chooseCity}: Props) {
  const {place, cityName, forecast, failed, retry} = useWeatherForecast(savedPlace);
  const name = cityName ?? place?.name ?? "Local Forecast";
  const current = forecast?.current;
  return <section className={"glass lit weather-screen" + (scanlines ? " scanlines" : "")} aria-label="Retro Weather">
    <header className="weather-mast">
      <div className="weather-bug"><span>Rabbit Ears</span><b>Weather</b></div>
      <h1>{program.title}</h1>
      {forecast && <WeatherClock timeZone={forecast.timezone}/>}
    </header>
    <div className="weather-board">
      <div className="weather-place-line"><h2 title={name}>{name}</h2>
        {!savedPlace && place === atlanta && <span>Default location</span>}
        {cityName && <span>{place?.name}</span>}</div>
      {forecast ? (program.id === "weather/current" ? <CurrentConditions current={forecast.current}/>
        : program.id === "weather/hourly" ? <HourlyForecast hours={forecast.hours}/>
        : <ExtendedOutlook days={forecast.days}/>)
        : !place ? <div className="weather-status" role="status">
          <strong>Finding your location…</strong>
          <small>Allow location for your local forecast.</small>
          <button onClick={chooseCity}>Choose a city</button>
        </div> : <div className="weather-status" role="status">
          <strong>{failed ? "Forecast unavailable" : "Receiving forecast…"}</strong>
          {failed && <button onClick={retry}>Retry forecast</button>}
        </div>}
    </div>
    <footer className="weather-lower">
      <b>Local<br/>Forecast</b>
      <div><strong>{current ? conditions(current.weather_code, current.is_day === 1).label + " and " + reading(current.temperature_2m, "°F") : name}</strong>
        <small>{current && (failed ? "Last report " : "As of ") + current.time.slice(5, 10).replace("-", "/") + " " + localHour(current.time, true) + " · "}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          {cityName && <> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></>}</small></div>
    </footer>
    {showNumber && <div className="station-id weather-id" role="status"><strong>CH 00</strong><span>Retro Weather</span></div>}
    {!muted && volume > 0 && <WeatherMusic volume={volume}/>}
  </section>;
}
