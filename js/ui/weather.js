// Weather on screen: a light 2D overlay (rain, snow, fog, heat haze) above the 3D view, and a chip under the minimap
// that says what the sky is doing and which way the wind blows. It only reads the world state; the sim owns the weather.
import { weatherAt, windAt, WX } from '../sim/weather.js';
import { phaseOf, clockText } from '../sim/light.js';

const PHASE = { day: 'Day', dawn: 'Dawn', dusk: 'Dusk', night: 'Night' };

/** Text for the weather chip and its tooltip. */
export function weatherSummary(state) {
  const kind = weatherAt(state), w = WX[kind], wind = windAt(state), time = state.time ?? 540;
  const windText = wind.str ? `${wind.name} from the ${wind.from}` : 'Calm';
  return {
    kind, wind,
    chip: `${w.i} ${clockText(time)} · ${w.n}${wind.str ? ` · 💨 ${wind.from}${wind.str > 1 ? '!' : ''}` : ''}`,
    tip: `${PHASE[phaseOf(time)]}, ${w.n}. Wind: ${windText}. ${w.d}${wind.str ? ' Wind carries smoke, steam and fire downwind and spoils ranged shots in a gale.' : ''}`,
  };
}

let current = null;
export function initWeather(view, renderer) {
  current?.destroy(); // entering a game again replaces the old overlay
  const game = document.getElementById('game');
  const chip = document.createElement('div');
  chip.id = 'wxchip';
  document.getElementById('topright')?.appendChild(chip);
  const cv = document.createElement('canvas');
  cv.id = 'wxfx';
  game.insertBefore(cv, document.getElementById('view').nextSibling);
  const ctx = cv.getContext('2d');
  const drops = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8, p: Math.random() * 6.28 }));
  let dead = false, last = performance.now(), shown = '', fade = 0, kindNow = 'clear', still = '';
  const resize = () => { cv.width = innerWidth; cv.height = innerHeight; still = ''; };
  resize(); addEventListener('resize', resize);

  const frame = (now) => {
    if (dead) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const S = view.state;
    if (S?.levelInfo) {
      const sum = weatherSummary(S);
      if (sum.chip !== shown) { shown = sum.chip; chip.textContent = sum.chip; chip.dataset.tip = sum.tip; }
      kindNow = sum.kind;
      const yaw = renderer.cam?.yaw ?? 0;
      const lean = sum.wind.str * (sum.wind.dx * Math.cos(yaw) - sum.wind.dz * Math.sin(yaw)) * 0.25; // screen-space slant
      const target = kindNow === 'clear' ? 0 : 1;
      fade += (target - fade) * Math.min(1, dt * 0.8);
      draw(kindNow, lean, sum.wind.str, dt, now);
    }
    requestAnimationFrame(frame);
  };
  function draw(kind, lean, wstr, dt, now) {
    const W = cv.width, H = cv.height;
    // Clear sky, fog and heat do not move. Painting them again would make the browser lay the whole canvas over the 3D view anew every frame.
    const blank = kind === 'clear' || fade < 0.02, picture = blank ? 'blank' : kind === 'fog' || kind === 'heat' ? kind + fade.toFixed(3) : '';
    if (picture && picture === still) return;
    still = picture;
    ctx.clearRect(0, 0, W, H);
    if (blank) return;
    if (kind === 'fog') {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.15, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, `rgba(205,215,222,${0.12 * fade})`); g.addColorStop(1, `rgba(205,215,222,${0.5 * fade})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      return;
    }
    if (kind === 'ash' || kind === 'dust') { // drifting grit across the whole view
      const ash = kind === 'ash';
      ctx.fillStyle = ash ? `rgba(70,64,60,${0.22 * fade})` : `rgba(214,170,96,${0.2 * fade})`; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ash ? `rgba(200,196,190,${0.7 * fade})` : `rgba(235,205,140,${0.6 * fade})`;
      const n = kind === 'dust' ? 90 : 60;
      for (let i = 0; i < n; i++) {
        const sp = ash ? 30 : 180 + (i % 7) * 40, x = ((i * 977 + now * 0.001 * (sp * (0.6 + wstr * 0.5) + lean * 80)) % (W + 40) + W + 40) % (W + 40) - 20;
        const y = ((i * 613 + now * 0.001 * (ash ? 40 : 30)) % (H + 20) + H + 20) % (H + 20) - 10;
        ctx.fillRect(x, y, ash ? 2 : 3, ash ? 2 : 1);
      }
      return;
    }
    if (kind === 'heat') {
      ctx.fillStyle = `rgba(255,170,60,${0.07 * fade})`; ctx.fillRect(0, 0, W, H);
      return;
    }
    if (kind === 'rain' || kind === 'storm') {
      if (kind === 'storm') { ctx.fillStyle = `rgba(20,28,45,${0.28 * fade})`; ctx.fillRect(0, 0, W, H); }
      ctx.strokeStyle = `rgba(190,215,255,${0.45 * fade})`; ctx.lineWidth = 1;
      ctx.beginPath();
      const fall = (kind === 'storm' ? 1500 : 1000) / H;
      for (const d of drops) {
        d.y += dt * fall * d.s; d.x += dt * lean * fall * d.s * 0.6;
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        if (d.x > 1) d.x -= 1; else if (d.x < 0) d.x += 1;
        const x = d.x * W, y = d.y * H;
        ctx.moveTo(x, y); ctx.lineTo(x + lean * 14 * d.s, y + 14 * d.s);
      }
      ctx.stroke();
      return;
    }
    if (kind === 'snow') {
      ctx.fillStyle = `rgba(255,255,255,${0.8 * fade})`;
      ctx.beginPath(); // one path for all flakes
      for (const d of drops) {
        d.y += dt * 0.07 * d.s; d.x += dt * (lean * 0.1 + Math.sin(now / 900 + d.p) * 0.015);
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        if (d.x > 1) d.x -= 1; else if (d.x < 0) d.x += 1;
        const x = d.x * W, y = d.y * H, r = 1.2 + d.s * 1.3;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.3);
      }
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
  return (current = { destroy() { dead = true; removeEventListener('resize', resize); cv.remove(); chip.remove(); } });
}
