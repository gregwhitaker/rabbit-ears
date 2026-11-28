import {compileSchedule} from "@rabbit-ears/schedule";
import type {Catalog, Media, Station} from "./catalog";

const programs: Media[] = [
  {id: "weather/current", title: "Current Conditions", durationMs: 20_000},
  {id: "weather/hourly", title: "Hourly Forecast", durationMs: 15_000},
  {id: "weather/outlook", title: "Extended Outlook", durationMs: 15_000}
];

export const weatherStation: Station = {
  id: "weather", number: 0, name: "Retro Weather", programIds: programs.map(program => program.id),
  mode: "off", breakInterval: "auto", timeline: {current: compileSchedule("weather", programs, [], "off", 0)}
};

// Channel 00 wraps back to the guide on 01, outside every library's saved numbers.
export function withWeatherStation(catalog: Catalog): Catalog {
  return {...catalog, stations: [...catalog.stations, weatherStation],
    numbers: {...catalog.numbers, [weatherStation.id]: weatherStation.number},
    media: {...catalog.media, ...Object.fromEntries(programs.map(program => [program.id, program]))}};
}
