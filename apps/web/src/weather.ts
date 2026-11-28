import {preference} from "./storage";

export interface WeatherPlace {
  name: string;
  latitude: number;
  longitude: number;
}

export const atlanta: WeatherPlace = {name: "Atlanta, GA", latitude: 33.749, longitude: -84.388};

function validPlace(place: WeatherPlace | null): place is WeatherPlace {
  return !!place && typeof place.name === "string" && !!place.name.trim() &&
    Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 &&
    Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180;
}

export function readWeatherPlace(): WeatherPlace | null {
  try {
    const saved = JSON.parse(preference("weather-place") ?? "null");
    if (validPlace(saved)) return saved;
  } catch { /* An older or incomplete preference can be replaced by choosing a city. */ }
  return null;
}

export async function findWeatherPlaces(query: string, signal: AbortSignal): Promise<WeatherPlace[]> {
  const params = new URLSearchParams({name: query, count: "5", language: "en"});
  const response = await fetch("https://geocoding-api.open-meteo.com/v1/search?" + params, {signal});
  if (!response.ok) throw new Error("Location search unavailable");
  const {results = []}: {results?: (WeatherPlace & {admin1?: string; country_code?: string})[]} = await response.json();
  return results.filter((place): boolean => validPlace(place)).map(place => ({
    name: [...new Set([place.name, place.admin1, place.country_code].filter(Boolean))].join(", "),
    latitude: place.latitude, longitude: place.longitude
  }));
}

export async function fetchDeviceCity(place: WeatherPlace, signal: AbortSignal): Promise<string | undefined> {
  const params = new URLSearchParams({lat: String(place.latitude), lon: String(place.longitude), lang: "en", limit: "3"});
  const response = await fetch("https://photon.komoot.io/reverse?" + params, {signal});
  if (!response.ok) throw new Error("City lookup unavailable");
  type Address = {city?: string; locality?: string; type?: string; name?: string; state?: string; country?: string};
  const {features}: {features: {properties?: Address}[]} = await response.json();
  for (const {properties: address} of features) {
    if (!address) continue;
    // A reverse result can be a street or building. Its address supplies the municipality.
    const city = address.city?.trim() || (address.type === "city" && address.name?.trim()) ||
      address.locality?.trim() || (address.type === "locality" && address.name?.trim());
    if (!city) continue;
    const region = address.state?.trim() || address.country?.trim();
    return region && region !== city ? city + ", " + region : city;
  }
}

type Reading = number | null;
type Current = {
  time: string; temperature_2m: Reading; apparent_temperature: Reading; relative_humidity_2m: Reading;
  pressure_msl: Reading; wind_speed_10m: Reading; wind_direction_10m: Reading; weather_code: Reading; is_day: Reading;
};

interface WeatherResponse {
  timezone: string;
  current: Current;
  hourly: {time: string[]; temperature_2m: Reading[]; weather_code: Reading[]; is_day: Reading[]; precipitation_probability: Reading[]};
  daily: {time: string[]; temperature_2m_max: Reading[]; temperature_2m_min: Reading[]; weather_code: Reading[]};
}

export async function fetchForecast(place: WeatherPlace, signal: AbortSignal) {
  const params = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude), timezone: "auto", forecast_days: "4",
    temperature_unit: "fahrenheit", wind_speed_unit: "mph",
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,pressure_msl,wind_speed_10m,wind_direction_10m,weather_code,is_day",
    hourly: "temperature_2m,weather_code,is_day,precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,weather_code"
  });
  const response = await fetch("https://api.open-meteo.com/v1/forecast?" + params, {signal});
  if (!response.ok) throw new Error("Forecast unavailable");
  const {timezone, current, hourly, daily}: WeatherResponse = await response.json();
  if (!current?.time || !timezone || !hourly?.time?.length || !daily?.time?.length) throw new Error("Incomplete forecast");
  // The API supplies ISO dates and hours in the station's local time, including tomorrow at midnight.
  const hours = hourly.time.flatMap((time, i) => time > current.time ? [{
    time, temperature: hourly.temperature_2m[i], code: hourly.weather_code[i], day: hourly.is_day[i],
    rain: hourly.precipitation_probability[i]
  }] : []).slice(0, 4);
  const days = daily.time.slice(1, 4).map((date, i) => ({
    date, high: daily.temperature_2m_max[i + 1], low: daily.temperature_2m_min[i + 1], code: daily.weather_code[i + 1]
  }));
  return {timezone, current, hours, days};
}
export type Forecast = Awaited<ReturnType<typeof fetchForecast>>;

export function reading(value: Reading, suffix = "") {
  return value != null && Number.isFinite(value) ? Math.round(value) + suffix : "—";
}

export function localHour(iso: string, minutes = false) {
  const hour = Number(iso.slice(11, 13));
  return (hour % 12 || 12) + (minutes ? iso.slice(13, 16) : "") + (hour < 12 ? " AM" : " PM");
}

export function wind(current: Current) {
  if (current.wind_speed_10m == null) return "—";
  if (current.wind_speed_10m < 0.5) return "Calm";
  const directions = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const direction = current.wind_direction_10m == null ? "" : directions[Math.round(current.wind_direction_10m / 22.5) % 16] + " ";
  return direction + reading(current.wind_speed_10m, " mph");
}

export type SkySymbol = "sun" | "moon" | "partly" | "partly-night" | "cloud" | "fog" | "rain" | "snow" | "storm" | "unknown";

export function conditions(code: Reading, day = true): {label: string; symbol: SkySymbol} {
  switch (code) {
    case 0: return {label: day ? "Sunny" : "Clear", symbol: day ? "sun" : "moon"};
    case 1: case 2: return {label: code === 2 ? "Partly cloudy" : day ? "Mostly sunny" : "Mostly clear", symbol: day ? "partly" : "partly-night"};
    case 3: return {label: "Overcast", symbol: "cloud"};
    case 45: case 48: return {label: "Fog", symbol: "fog"};
    case 51: case 53: case 55: return {label: "Drizzle", symbol: "rain"};
    case 56: case 57: case 66: case 67: return {label: "Freezing rain", symbol: "rain"};
    case 61: case 63: case 65: return {label: "Rain", symbol: "rain"};
    case 80: case 81: case 82: return {label: "Showers", symbol: "rain"};
    case 71: case 73: case 75: case 77: case 85: case 86: return {label: "Snow", symbol: "snow"};
    case 95: case 96: case 99: return {label: "Thunderstorms", symbol: "storm"};
    default: return {label: "Unavailable", symbol: "unknown"};
  }
}
