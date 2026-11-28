import {stationNumber, type Channel, type Media} from "./catalog";

export function ChannelInfo({station, program}: {station: Channel; program?: Media}) {
  return <div className="station-id" role="status">
    <strong>CH {stationNumber(station.number)}</strong>
    <span>{station.name}</span>
    {program && <small>{program.decade ? "Commercial · " : ""}{program.title}</small>}
  </div>;
}
