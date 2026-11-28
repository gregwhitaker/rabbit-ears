import {useEffect, useRef, useState, type FormEvent} from "react";
import {ChevronRight, LocateFixed, MapPin} from "lucide-react";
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
    <strong className="weather-location"><MapPin aria-hidden="true"/>{place?.name ?? "My location"}</strong>
    <form className="menu-input-row" onSubmit={submit}>
      <input className="menu-input" aria-label="City or ZIP code" placeholder="City or ZIP code" value={query} onChange={e => {
        search.current?.abort(); setQuery(e.target.value); setResults([]); setStatus("");
      }}/>
      <button type="submit" className="menu-button" disabled={query.trim().length < 2}>Search</button>
    </form>
    {status && <small className="menu-note" role="status">{status}</small>}
    {results.length > 0 && <div className="menu-list">
      {results.map(result => <button key={result.latitude + "," + result.longitude} onClick={() => choose(result)}>
        <span>{result.name}</span><ChevronRight aria-hidden="true"/></button>)}
    </div>}
    <button className="menu-text-button" onClick={() => choose(null)}><LocateFixed aria-hidden="true"/>Use my location</button>
  </div>;
}
