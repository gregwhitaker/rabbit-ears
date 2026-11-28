import {useEffect, useRef, type MouseEvent, type ReactNode} from "react";
import {FolderOpen, Menu, Minus, Plus, Power, Volume2, VolumeX} from "lucide-react";
import {stationNumber} from "./catalog";

interface Props {
  children: ReactNode; number: number; dialIndex: number; channelCount: number; on: boolean; muted: boolean; volume: number;
  tune: (step: number) => void; power: () => void; mute: () => void; setVolume: (n: number) => void;
  openFolder: () => void; menu: () => void; menuOpen: boolean;
}

export function Cabinet({children, number, dialIndex, channelCount, on, muted, volume, tune, power, mute, setVolume, openFolder, menu, menuOpen}: Props) {
  const dial = useRef<HTMLButtonElement>(null);
  const angle = (dialIndex - 2) * 360 / channelCount - 39;
  // A rotation matrix lets CSS animate the short arc when the channel list wraps.
  const gripTransform = new DOMMatrix().rotate(angle).toString();

  function clickDial(event: MouseEvent<HTMLButtonElement>) {
    const {left, width} = event.currentTarget.getBoundingClientRect();
    // Keyboard activation has no click position and advances the dial.
    const leftHalf = event.detail > 0 && event.clientX < left + width / 2;
    tune(leftHalf ? -1 : 1);
  }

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
          <div className="dial-ring">
            <button ref={dial} className="dial" onClick={clickDial} aria-label="Turn channel dial"
              title="Click the left half for the previous channel or the right half for the next. Scroll to tune.">
              <span style={{transform: gripTransform}}/>
            </button>
          </div>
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
