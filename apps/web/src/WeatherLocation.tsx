import {useEffect, useRef, useState, type FormEvent} from "react";
import {findWeatherPlaces, type WeatherPlace} from "./weather";

export function WeatherLocation({place, choose}: {place: WeatherPlace | null; choose: (place: WeatherPlace | null) => void}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WeatherPlace[]>([]);
  const [status, setStatus] = useState("");
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const name = query.trim();
    if (name.length < 2) return;
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    setStatus("Searching…");
    setResults([]);
    try {
      const places = await findWeatherPlaces(name, controller.signal);
      if (controller.signal.aborted) return;
      setResults(places);
      setStatus(places.length ? "" : "No locations found. Try a nearby city.");
    } catch {
      if (!controller.signal.aborted) setStatus("Location search is unavailable. Try again.");
    }
  }
  return <div className="weather-settings">
    <div className="menu-field"><span>Forecast location</span><strong>{place?.name ?? "My location"}</strong></div>
    <button className="menu-link" onClick={() => choose(null)}>Use my location</button>
    <form onSubmit={submit}>
      <input aria-label="City or ZIP code" placeholder="City or ZIP code" value={query} onChange={e => {
        search.current?.abort(); setQuery(e.target.value); setResults([]); setStatus("");
      }}/>
      <button type="submit" className="menu-link" disabled={query.trim().length < 2}>Search</button>
    </form>
    {status && <small role="status">{status}</small>}
    {results.map(result => <button key={result.latitude + "," + result.longitude} className="menu-link"
      onClick={() => choose(result)}>{result.name}</button>)}
  </div>;
}
