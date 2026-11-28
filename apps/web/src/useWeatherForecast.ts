import {useEffect, useState} from "react";
import {atlanta, fetchDeviceCity, fetchForecast, type Forecast, type WeatherPlace} from "./weather";

const refreshMs = 15 * 60_000;
let lastReport: {place: string; fetchedAt: number; forecast: Forecast} | undefined;
let lastCity: {key: string; name: string} | undefined;

function useDeviceLocation(enabled: boolean) {
  const [place, setPlace] = useState<WeatherPlace | null>(null);
  useEffect(() => {
    if (!enabled) return;
    if (!navigator.geolocation) { setPlace(atlanta); return; }
    let watch: number | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    let permission: PermissionStatus | undefined;
    let active = true;
    function stop() {
      generation++;
      clearTimeout(deadline);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      watch = undefined;
    }
    function locate() {
      stop();
      if (document.hidden) return;
      const current = generation;
      let hasFix = false;
      function useAtlanta() {
        if (generation !== current) return;
        clearTimeout(deadline);
        deadline = undefined;
        hasFix = false;
        setPlace(atlanta);
      }
      // The browser's position timeout can start after the permission prompt is answered.
      deadline = setTimeout(useAtlanta, 10_000);
      try {
        watch = navigator.geolocation.watchPosition(({coords}) => {
          if (generation !== current) return;
          clearTimeout(deadline);
          deadline = undefined;
          hasFix = true;
          // Both weather and city lookups use the same approximate position.
          const latitude = Math.round(coords.latitude * 100) / 100;
          const longitude = Math.round(coords.longitude * 100) / 100;
          const name = Math.abs(latitude).toFixed(2) + "°" + (latitude < 0 ? "S" : "N") + " · " +
            Math.abs(longitude).toFixed(2) + "°" + (longitude < 0 ? "W" : "E");
          setPlace(old => old?.latitude === latitude && old.longitude === longitude ? old : {name, latitude, longitude});
        }, error => {
          if (generation !== current) return;
          if (!hasFix || error.code === 1) useAtlanta();
          // A moving device may briefly lose its fix between two valid positions.
          else if (deadline === undefined) deadline = setTimeout(useAtlanta, 10_000);
        }, {enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000});
      } catch { useAtlanta(); }
    }
    locate();
    void navigator.permissions?.query({name: "geolocation"}).then(status => {
      if (!active) return;
      permission = status;
      status.addEventListener("change", locate);
    }).catch(() => {});
    document.addEventListener("visibilitychange", locate);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", locate);
    return () => {
      active = false;
      stop();
      permission?.removeEventListener("change", locate);
      document.removeEventListener("visibilitychange", locate);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", locate);
    };
  }, [enabled]);
  return place;
}

function useDeviceCity(device: WeatherPlace | null) {
  const key = device && device.latitude + "," + device.longitude;
  const [city, setCity] = useState(lastCity);
  useEffect(() => {
    if (!device || !key) return;
    if (lastCity?.key === key) { setCity(lastCity); return; }
    const place = device;
    const placeKey = key;
    let request: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout>;
    let active = true;
    async function lookup() {
      if (request || document.hidden || lastCity?.key === placeKey) return;
      clearTimeout(retry);
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 10_000);
      try {
        const name = await fetchDeviceCity(place, controller.signal);
        if (name && !controller.signal.aborted) {
          lastCity = {key: placeKey, name};
          setCity(lastCity);
        }
      } catch { /* The coordinates still identify the local forecast while the lookup is unavailable. */ }
      finally {
        clearTimeout(timeout);
        request = undefined;
        if (active && lastCity?.key !== placeKey) retry = setTimeout(lookup, refreshMs);
      }
    }
    void lookup();
    window.addEventListener("online", lookup);
    document.addEventListener("visibilitychange", lookup);
    return () => {
      active = false;
      request?.abort();
      clearTimeout(retry);
      window.removeEventListener("online", lookup);
      document.removeEventListener("visibilitychange", lookup);
    };
  }, [device, key]);
  return city?.key === key ? city.name : undefined;
}

export function useWeatherForecast(savedPlace: WeatherPlace | null) {
  const device = useDeviceLocation(!savedPlace);
  const place = savedPlace ?? device;
  const cityName = useDeviceCity(savedPlace || device === atlanta ? null : device);
  const key = place && place.latitude + "," + place.longitude;
  const [report, setReport] = useState(lastReport);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!place || key === null) return;
    const location = place;
    const placeKey = key;
    let active = true;
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      if (request || document.hidden) return;
      clearTimeout(timer);
      const validUntil = lastReport?.place === key ? lastReport.fetchedAt + refreshMs : 0;
      if (validUntil > Date.now()) {
        setReport(lastReport);
        timer = setTimeout(update, validUntil - Date.now());
        return;
      }
      request = new AbortController();
      const timeout = setTimeout(() => request?.abort(), 15_000);
      setFailure(null);
      try {
        const forecast = await fetchForecast(location, request.signal);
        if (!active) return;
        lastReport = {place: placeKey, forecast, fetchedAt: Date.now()};
        setReport(lastReport);
      } catch {
        if (active) setFailure(placeKey);
      } finally {
        clearTimeout(timeout);
        request = undefined;
        if (active) timer = setTimeout(update, refreshMs);
      }
    }
    void update();
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      request?.abort();
      clearTimeout(timer);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [key, place, attempt]);
  return {place, cityName, forecast: report?.place === key ? report.forecast : undefined, failed: key !== null && failure === key,
    retry: () => setAttempt(value => value + 1)};
}
