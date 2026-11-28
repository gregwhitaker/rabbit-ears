import {useLayoutEffect, useRef} from "react";

// Render at the resolution of the interference, then scale it to the glass.
const width = 360;
const height = 264;
const frameMs = 80;
const wave = Float32Array.from({length: 256}, (_, i) => Math.sin(i * Math.PI / 128));

function paintInterference(image: ImageData, frame: number) {
  const pixels = image.data;
  const roll = .80 - frame * .009;
  let random = (frame + 1) * 7919;
  let offset = 0;
  for (let y = 0; y < height; y++) {
    const line = y / height;
    const distance = line - roll - Math.round(line - roll);
    const band = Math.exp(-((distance / .17) ** 2));
    const violet = Math.exp(-(((distance + .12) / .025) ** 2));
    const tracking = 105 * Math.sin(y * .047 + frame * .095) + 47 * Math.sin(y * .19 - frame * .13);
    const level = 66 + line * 9 + band * 80 + 5 * wave[(y * 13 + frame) & 255];
    let previous = 0;
    for (let x = 0; x < width; x++) {
      random = (Math.imul(random, 1664525) + 1013904223) | 0;
      const noise = (random >>> 24) - 128;
      const grain = .30 * noise + .11 * previous;
      previous = noise;
      const ripple = wave[(x * 2 + tracking) & 255];
      const scan = wave[(y * 78 + x * .6 + ripple * 38) & 255];
      const carrier = wave[(x * 22 + y * 5 + tracking) & 255];
      const light = level + grain + 21 * scan + 19 * carrier;
      pixels[offset++] = light + 20 * violet;
      pixels[offset++] = light + 23 - 8 * violet;
      pixels[offset++] = light + 64 - 18 * band + 9 * violet;
      pixels[offset++] = 255;
    }
  }
}

export function TuningInterference({receiving, duration, elapsed}: {receiving: boolean; duration: number; elapsed: number}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const displacement = useRef<SVGFEDisplacementMapElement>(null);
  const sequence = useRef(0);
  useLayoutEffect(() => {
    const surface = canvas.current!;
    const context = surface.getContext("2d", {alpha: false});
    if (!context) return;
    const image = context.createImageData(width, height);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    const receptionStart = start - elapsed;
    const first = sequence.current;
    const tubeWidth = surface.clientWidth;
    let last = -1;
    let request = 0;
    function draw(now: number) {
      const frame = motion.matches ? 0 : first + Math.floor((now - start) / frameMs);
      if (frame !== last) {
        last = frame;
        sequence.current = frame;
        paintInterference(image, frame);
        context!.putImageData(image, 0, 0);
        const strength = receiving ? Math.min(1, Math.max(0, (1 - (now - receptionStart) / duration) / .43)) : 1;
        const shift = tubeWidth * (.12 + .035 * Math.sin(frame * .37)) * strength;
        displacement.current?.setAttribute("scale", String(Math.round(shift)));
      }
      if (!motion.matches) request = requestAnimationFrame(draw);
    }
    function restart() {
      cancelAnimationFrame(request);
      last = -1;
      draw(performance.now());
    }
    restart();
    motion.addEventListener("change", restart);
    return () => {
      cancelAnimationFrame(request);
      motion.removeEventListener("change", restart);
    };
  }, [receiving, duration, elapsed]);

  return <>
    <svg className="youtube-tracking-filter" width="0" height="0" aria-hidden="true" focusable="false">
      <defs><filter id="youtube-tracking" x="-8%" y="0%" width="116%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0 .033" numOctaves="2" seed="7"/>
        <feColorMatrix type="matrix" values="2.2 0 0 0 -.6  0 0 0 0 .5  0 0 0 0 0  0 0 0 0 1" result="tracking"/>
        <feDisplacementMap ref={displacement} in="SourceGraphic" in2="tracking" xChannelSelector="R" yChannelSelector="G"/>
      </filter></defs>
    </svg>
    <canvas className="youtube-interference" ref={canvas} width={width} height={height} aria-hidden="true"/>
  </>;
}
