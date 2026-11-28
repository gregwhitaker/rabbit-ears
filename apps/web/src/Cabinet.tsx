import {useEffect, useRef, type CSSProperties, type ReactNode} from "react";
import {FolderOpen, Menu, Minus, Plus, Power, Volume2, VolumeX} from "lucide-react";
import {stationNumber} from "./catalog";

interface Props {
  children: ReactNode; number: number; on: boolean; muted: boolean; volume: number;
  tune: (step: number) => void; power: () => void; mute: () => void; setVolume: (n: number) => void;
  openFolder: () => void; menu: () => void; menuOpen: boolean;
}

export function Cabinet({children, number, on, muted, volume, tune, power, mute, setVolume, openFolder, menu, menuOpen}: Props) {
  const dial = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = dial.current;
    if (!el) return;
    let last = 0;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (Math.abs(e.deltaY) > 1 && performance.now() - last > 180) {
        last = performance.now();
        tune(e.deltaY > 0 ? 1 : -1);
      }
    }
    el.addEventListener("wheel", wheel, {passive:false});
    return () => el.removeEventListener("wheel", wheel);
  }, [tune]);
  return <div className="cabinet">
    <div className="receiver">
      <div className="tube"><div className="tube-rim">{children}</div></div>
      <div className="hardware" aria-label="Television controls">
        <div className="dial-section">
          <div className="dial-label">CHANNEL</div>
          <output className={"channel-window" + (on ? "" : " dark")}>{on ? stationNumber(number) : "– –"}</output>
          <button ref={dial} className="dial-ring" onClick={() => tune(1)}
            aria-label="Turn channel dial" title="Click for the next channel or scroll to tune"
            style={{"--turn": ((number - 2) * 27 - 39) + "deg"} as CSSProperties}>
            <span className="dial" aria-hidden="true"><span/></span>
          </button>
          <div className="rocker">
            <button aria-label="Previous channel" title="Previous channel" onClick={() => tune(-1)}><Minus/></button>
            <button aria-label="Next channel" title="Next channel" onClick={() => tune(1)}><Plus/></button>
          </div>
        </div>
        <div className="speaker" aria-hidden="true" />
        <div className="source-keys">
          <button aria-label="Open folder" title="Open video folder" onClick={openFolder}><FolderOpen/><span>FOLDER</span></button>
          <button aria-label="Television menu" title="Television menu" aria-expanded={menuOpen} onClick={menu}><Menu/><span>MENU</span></button>
        </div>
        <div className="voice">
          <label htmlFor="cabinet-volume">VOLUME</label>
          <div><button onClick={mute} title={muted ? "Unmute (M)" : "Mute (M)"} aria-label={muted ? "Unmute" : "Mute"}>
            {muted ? <VolumeX/> : <Volume2/>}</button>
            <input id="cabinet-volume" type="range" min="0" max="100" value={Math.round(volume * 100)}
              onChange={e => setVolume(Number(e.target.value) / 100)} />
          </div>
        </div>
        <button className={"power-switch" + (on ? " is-on" : "")} aria-pressed={on} onClick={power} title={on ? "Turn off" : "Turn on"}>
          <Power size={12}/><span>POWER</span><i/>
        </button>
      </div>
    </div>
    <div className="cabinet-feet" aria-hidden="true"><i/><i/></div>
  </div>;
}
