import {useLayoutEffect, useRef} from "react";
import type {SkySymbol} from "./weather";

// Draw at character-generator resolution. The CRT scales the pixels with the picture.
function drawSymbol(ctx: CanvasRenderingContext2D, symbol: SkySymbol) {
  ctx.clearRect(0, 0, 80, 58);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#273353";

  if (symbol === "sun" || symbol === "partly") {
    const x = symbol === "sun" ? 40 : 52;
    const y = symbol === "sun" ? 29 : 21;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#ffd756";
    for (let ray = 0; ray < 12; ray++) {
      ctx.beginPath();
      ctx.moveTo(-2, -16); ctx.lineTo(0, -24); ctx.lineTo(2, -16); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.rotate(Math.PI / 6);
    }
    const gold = ctx.createLinearGradient(0, -14, 0, 15);
    gold.addColorStop(0, "#fff8aa"); gold.addColorStop(0.55, "#ffdc4a"); gold.addColorStop(1, "#f69b22");
    ctx.fillStyle = gold;
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (symbol === "moon" || symbol === "partly-night") {
    ctx.fillStyle = "#fff1ac";
    ctx.beginPath(); ctx.moveTo(52, 5);
    ctx.bezierCurveTo(26, 6, 24, 44, 54, 44);
    ctx.bezierCurveTo(67, 44, 72, 36, 73, 31);
    ctx.bezierCurveTo(52, 40, 40, 18, 52, 5);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff9d7";
    for (const [x, y] of [[16, 28], [65, 12], [27, 9]]) {
      ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x, y - 2, 1, 5);
    }
  }
  if (symbol !== "sun" && symbol !== "moon" && symbol !== "unknown") {
    const gray = ctx.createLinearGradient(0, 15, 0, 45);
    const dark = symbol === "storm" || symbol === "rain";
    gray.addColorStop(0, dark ? "#ccd8e5" : "#fffff0");
    gray.addColorStop(0.55, dark ? "#99adc7" : "#e1e8ea");
    gray.addColorStop(1, dark ? "#68789e" : "#a5b7cf");
    ctx.fillStyle = gray;
    ctx.beginPath(); ctx.moveTo(16, 44);
    ctx.bezierCurveTo(1, 44, 1, 26, 16, 25);
    ctx.bezierCurveTo(17, 15, 27, 13, 33, 18);
    ctx.bezierCurveTo(42, 3, 61, 11, 61, 25);
    ctx.bezierCurveTo(78, 22, 81, 44, 65, 44);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (symbol === "fog") {
    ctx.strokeStyle = "#ecf4ff";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, 48); ctx.lineTo(63, 48); ctx.moveTo(18, 53); ctx.lineTo(70, 53); ctx.stroke();
  }
  if (symbol === "rain" || symbol === "snow") {
    ctx.strokeStyle = symbol === "rain" ? "#81d9ff" : "#ecf4ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 20; x <= 60; x += 10) {
      ctx.moveTo(x, 47); ctx.lineTo(x - 4, 54);
      if (symbol === "snow") { ctx.moveTo(x - 5, 49); ctx.lineTo(x + 1, 52); }
    }
    ctx.stroke();
  }
  if (symbol === "storm") {
    ctx.fillStyle = "#ffe45b";
    ctx.beginPath(); ctx.moveTo(42, 36); ctx.lineTo(34, 47); ctx.lineTo(42, 47);
    ctx.lineTo(37, 57); ctx.lineTo(54, 42); ctx.lineTo(46, 42); ctx.lineTo(51, 36);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

export function WeatherSymbol({symbol}: {symbol: SkySymbol}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawSymbol(ctx, symbol);
  }, [symbol]);
  return <canvas ref={canvas} className="weather-symbol" width="80" height="58" aria-hidden="true"/>;
}
