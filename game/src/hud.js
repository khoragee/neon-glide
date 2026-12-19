// Cockpit HUD on a 2D canvas: ALT/SPD/HDG readouts, heading tape, attitude indicator, fuel/hull/throttle bars,
// mission text, score, combo, beat meter, stall warning and the landing (glide-slope) display.
import { CSS } from './palette.js';
import { clamp } from './math.js';

function glow(ctx, color, blur = 10) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function panel(ctx, x, y, w, h, edge = CSS.panelEdge) {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.fillStyle = CSS.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  glow(ctx, edge, 8);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  glow(ctx, color, 8);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

function bar(ctx, x, y, w, h, frac, color, label, valueText) {
  panel(ctx, x, y, w, h + 26, 'rgba(138,77,255,0.6)');
  text(ctx, label, x + 10, y + 12, 13, CSS.white, 'left', 700);
  text(ctx, valueText, x + w - 10, y + 12, 13, color, 'right', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x + 10, y + 22, w - 20, h - 2);
  glow(ctx, color, 12);
  ctx.fillStyle = color;
  ctx.fillRect(x + 10, y + 22, (w - 20) * clamp(frac, 0, 1), h - 2);
  ctx.shadowBlur = 0;
  for (let i = 1; i < 10; i++) {
    ctx.fillStyle = 'rgba(5,5,20,0.6)';
    ctx.fillRect(x + 10 + ((w - 20) * i) / 10, y + 22, 2, h - 2);
  }
}

function headingTape(ctx, W, hdg) {
  const w = Math.min(560, W * 0.46), x0 = W / 2 - w / 2, y = 16, h = 46;
  panel(ctx, x0, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 2, y, w - 4, h);
  ctx.clip();
  const pxPerDeg = w / 90;
  for (let d = Math.floor(hdg - 50); d <= hdg + 50; d++) {
    if (d % 5) continue;
    const x = W / 2 + (d - hdg) * pxPerDeg;
    const n = ((d % 360) + 360) % 360;
    const major = n % 10 === 0;
    ctx.strokeStyle = CSS.cyan;
    glow(ctx, CSS.cyan, 6);
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + h - 2);
    ctx.lineTo(x, y + h - (major ? 14 : 8));
    ctx.stroke();
    if (n % 30 === 0) {
      const lbl = n === 0 ? 'N' : n === 90 ? 'E' : n === 180 ? 'S' : n === 270 ? 'W' : String(n / 10).padStart(2, '0');
      text(ctx, lbl, x, y + 15, 14, n % 90 === 0 ? CSS.magenta : CSS.cyan, 'center', 800);
    }
  }
  ctx.restore();
  // Pointer and readout.
  glow(ctx, CSS.amber, 10);
  ctx.fillStyle = CSS.amber;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h - 16);
  ctx.lineTo(W / 2 - 7, y + h + 2);
  ctx.lineTo(W / 2 + 7, y + h + 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  panel(ctx, W / 2 - 56, y + h + 6, 112, 30, CSS.amber);
  text(ctx, `HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}`, W / 2, y + h + 21, 18, CSS.amber, 'center', 800);
}

function readout(ctx, x, y, label, value, unit, color, extra) {
  panel(ctx, x, y, 170, 70, color);
  text(ctx, label, x + 12, y + 16, 13, CSS.white, 'left', 700);
  text(ctx, value, x + 118, y + 44, 30, color, 'right', 800);
  text(ctx, unit, x + 124, y + 48, 15, color, 'left', 700);
  if (extra) text(ctx, extra, x + 158, y + 16, 12, color, 'right', 700);
}

function attitude(ctx, cx, cy, r, pitch, bank) {
  ctx.save();
  panel(ctx, cx - r - 8, cy - r - 8, r * 2 + 16, r * 2 + 16);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((-bank * Math.PI) / 180);
  const pp = r / 30; // pixels per degree of pitch
  // Clamp the horizon to the dial's edge so a steep climb or dive still shows which half is sky.
  const off = clamp(pitch * pp, -r * 0.92, r * 0.92);
  ctx.fillStyle = 'rgba(41,120,255,0.28)';
  ctx.fillRect(-r * 2, -r * 4 + off, r * 4, r * 4);
  ctx.fillStyle = 'rgba(255,43,214,0.22)';
  ctx.fillRect(-r * 2, off, r * 4, r * 4);
  glow(ctx, CSS.cyan, 8);
  ctx.strokeStyle = CSS.cyan;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 2, off);
  ctx.lineTo(r * 2, off);
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let d = -30; d <= 30; d += 10) {
    if (!d) continue;
    const y = off - d * pp;
    const w = r * 0.32;
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    text(ctx, String(Math.abs(d)), w + 12, y, 10, CSS.cyan, 'center', 600);
  }
  ctx.restore();
  // Fixed aircraft symbol and bank scale.
  glow(ctx, CSS.amber, 8);
  ctx.strokeStyle = CSS.amber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx, cy + r * 0.12);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const t = ((a - 90) * Math.PI) / 180;
    const l = a % 30 === 0 ? 10 : 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r);
    ctx.lineTo(cx + Math.cos(t) * (r - l), cy + Math.sin(t) * (r - l));
    ctx.stroke();
  }
  const bt = ((-bank - 90) * Math.PI) / 180;
  ctx.fillStyle = CSS.amber;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bt) * (r - 12), cy + Math.sin(bt) * (r - 12));
  ctx.lineTo(cx + Math.cos(bt + 0.08) * (r - 2), cy + Math.sin(bt + 0.08) * (r - 2));
  ctx.lineTo(cx + Math.cos(bt - 0.08) * (r - 2), cy + Math.sin(bt - 0.08) * (r - 2));
  ctx.fill();
  ctx.shadowBlur = 0;
  text(ctx, 'ATTITUDE', cx, cy + r + 20, 11, CSS.white, 'center', 700);
}

function beatMeter(ctx, cx, y, beatIndex, phase, pulse, inZone) {
  const w = 300;
  panel(ctx, cx - w / 2, y, w, 52, inZone ? CSS.magenta : CSS.panelEdge);
  text(ctx, 'BEAT', cx - w / 2 + 12, y + 14, 12, CSS.white, 'left', 700);
  text(ctx, inZone ? 'TAP SPACE ON THE BEAT' : '124 BPM', cx + w / 2 - 12, y + 14, 11, inZone ? CSS.magenta : CSS.cyan, 'right', 700);
  const cur = ((beatIndex % 4) + 4) % 4;
  for (let i = 0; i < 4; i++) {
    const x = cx - 90 + i * 60;
    const on = i === cur;
    glow(ctx, on ? CSS.magenta : CSS.cyan, on ? 18 * pulse + 4 : 4);
    ctx.fillStyle = on ? CSS.magenta : 'rgba(41,243,255,0.35)';
    ctx.beginPath();
    ctx.arc(x, y + 34, on ? 7 + pulse * 5 : 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Closing brackets that meet on the next beat.
  const gap = (1 - phase) * 40 + 6;
  const nx = cx - 90 + ((cur + 1) % 4) * 60;
  ctx.strokeStyle = CSS.amber;
  glow(ctx, CSS.amber, 8);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(nx - gap, y + 26); ctx.lineTo(nx - gap, y + 42);
  ctx.moveTo(nx + gap, y + 26); ctx.lineTo(nx + gap, y + 42);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function landingDisplay(ctx, W, H, gs, info) {
  const x = 24, y = H * 0.42 + 58, w = 220, h = 146;
  panel(ctx, x, y, w, h + 64, CSS.lime);
  text(ctx, 'LANDING', x + 12, y + 16, 13, CSS.lime, 'left', 800);
  text(ctx, info.name, x + w - 10, y + 16, 10, CSS.white, 'right', 600);
  const cx = x + w / 2 - 14, cy = y + 28 + h / 2 - 8;
  ctx.strokeStyle = 'rgba(125,255,106,0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - 52, cy - 52, 104, 104);
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy); ctx.lineTo(cx + 52, cy);
  ctx.moveTo(cx, cy - 52); ctx.lineTo(cx, cy + 52);
  ctx.stroke();
  for (let i = -2; i <= 2; i++) {
    if (!i) continue;
    ctx.beginPath(); ctx.arc(cx + 58, cy + i * 21, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + i * 21, cy + 58, 3, 0, Math.PI * 2); ctx.stroke();
  }
  // Glide-slope diamond (vertical) and localizer bar (lateral). Full scale = 2 dots.
  const vDot = clamp(-gs.vertical / Math.max(8, gs.distance * 0.012), -2.2, 2.2);
  const lDot = clamp(-gs.lateral / Math.max(6, gs.distance * 0.01), -2.2, 2.2);
  glow(ctx, CSS.magenta, 12);
  ctx.fillStyle = CSS.magenta;
  const dy = cy + vDot * 21;
  ctx.beginPath();
  ctx.moveTo(cx + 58, dy - 8); ctx.lineTo(cx + 66, dy); ctx.lineTo(cx + 58, dy + 8); ctx.lineTo(cx + 50, dy);
  ctx.fill();
  ctx.strokeStyle = CSS.magenta;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx + lDot * 21, cy - 46); ctx.lineTo(cx + lDot * 21, cy + 46);
  ctx.moveTo(cx - 46, cy + vDot * 21); ctx.lineTo(cx + 46, cy + vDot * 21);
  ctx.stroke();
  ctx.shadowBlur = 0;
  text(ctx, 'G/S', cx + 58, cy - 62, 10, CSS.lime, 'center', 700);
  const ly = y + h + 14;
  text(ctx, `DIST ${(Math.max(0, gs.distance) / 1000).toFixed(2)} km`, x + 12, ly, 13, CSS.white, 'left', 700);
  text(ctx, `VS ${info.vs.toFixed(1)} m/s`, x + w - 10, ly, 13, Math.abs(info.vs) > 4 ? CSS.red : CSS.lime, 'right', 800);
  const slope = gs.vertical > 8 ? 'HIGH' : gs.vertical < -8 ? 'LOW' : 'ON SLOPE';
  text(ctx, `GLIDE ${slope}`, x + 12, ly + 24, 13, slope === 'ON SLOPE' ? CSS.lime : CSS.amber, 'left', 800);
  text(ctx, `HDG ${String(Math.round(info.rwyHdg)).padStart(3, '0')}`, x + w - 10, ly + 24, 13, CSS.white, 'right', 700);
}

// Flight-path marker: a small circle with wings and a tail showing where the velocity vector points.
// Radial light streaks from the screen centre: the feel of speed, strongest when boosting.
// Each streak has a fixed angle; t (in beats) slides it outward so they pulse with the music.
function speedStreaks(ctx, W, H, k, t) {
  const cx = W / 2, cy = H * 0.44;
  const reach = Math.hypot(W, H) * 0.6;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996 + 0.7; // golden angle spreads them evenly without a pattern
    const lane = (i * 0.618034) % 1;
    const f = (lane + t * 0.9) % 1;
    const r0 = reach * (0.28 + f * 0.62);
    const len = reach * (0.06 + 0.14 * k) * (0.5 + lane);
    const ca = Math.cos(a), sa = Math.sin(a);
    ctx.globalAlpha = k * 0.55 * Math.sin(f * Math.PI);
    ctx.strokeStyle = i % 3 === 0 ? CSS.magenta : CSS.cyan;
    ctx.lineWidth = 1 + lane * 1.6 * k;
    ctx.beginPath();
    ctx.moveTo(cx + ca * r0, cy + sa * r0 * 0.62);
    ctx.lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len) * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

// Expanding ring on the screen after flying through a ring; a perfect pass draws it twice as wide.
function shockwave(ctx, W, H, sh) {
  const p = clamp(sh.t / 0.6, 0, 1);
  const r = (sh.big ? 120 : 70) + p * (sh.big ? 520 : 320);
  ctx.save();
  ctx.globalAlpha = (1 - p) * (sh.big ? 0.9 : 0.6);
  ctx.strokeStyle = sh.color;
  glow(ctx, sh.color, 18);
  ctx.lineWidth = (sh.big ? 10 : 6) * (1 - p) + 1;
  ctx.beginPath();
  ctx.ellipse(W / 2, H * 0.44, r, r * 0.7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function flightPathMarker(ctx, x, y) {
  ctx.save();
  glow(ctx, CSS.lime, 10);
  ctx.strokeStyle = CSS.lime;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.moveTo(x - 7, y); ctx.lineTo(x - 20, y);
  ctx.moveTo(x + 7, y); ctx.lineTo(x + 20, y);
  ctx.moveTo(x, y - 7); ctx.lineTo(x, y - 15);
  ctx.stroke();
  ctx.restore();
}

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');

  // W, H are CSS pixels; the caller sets the device-pixel transform.
  function draw(h, W, H) {
    if (!h) return;
    ctx.lineJoin = 'round';
    // Drawn first so the instruments sit on top of the streaks and shockwave.
    if (h.rush > 0.05) speedStreaks(ctx, W, H, h.rush, h.beatIndex + h.phase);
    if (h.shock) shockwave(ctx, W, H, h.shock);
    headingTape(ctx, W, h.heading);

    const midY = H * 0.42;
    readout(ctx, 24, midY - 40, 'SPEED', String(Math.round(h.speedKt)), 'kt', h.stallWarn ? CSS.red : CSS.cyan, `THR ${Math.round(h.throttle * 100)}%`);
    readout(ctx, W - 194, midY - 40, 'ALTITUDE', String(Math.round(h.alt)), 'm', CSS.cyan, `AGL ${Math.round(h.agl)}`);
    text(ctx, `G ${h.gLoad.toFixed(1)}`, 36, midY + 46, 13, CSS.violet, 'left', 700);
    text(ctx, `VS ${h.vs >= 0 ? '+' : ''}${h.vs.toFixed(1)}`, W - 36, midY + 46, 13, CSS.violet, 'right', 700);

    // Mission text, top left.
    panel(ctx, 20, 16, 300, 74, CSS.magenta);
    text(ctx, h.missionName, 32, 34, 16, CSS.magenta, 'left', 800);
    text(ctx, h.objective, 32, 56, 13, CSS.white, 'left', 600);
    text(ctx, h.objective2 || '', 32, 76, 12, CSS.cyan, 'left', 600);

    // Score / combo, top right.
    panel(ctx, W - 230, 16, 210, 74, CSS.amber);
    text(ctx, 'SCORE', W - 218, 32, 12, CSS.white, 'left', 700);
    text(ctx, String(h.score).padStart(6, '0'), W - 32, 36, 22, CSS.amber, 'right', 800);
    text(ctx, 'COMBO', W - 218, 64, 12, CSS.white, 'left', 700);
    text(ctx, h.combo > 0 ? `PERFECT x${h.combo}` : '—', W - 32, 66, 18, h.combo > 0 ? CSS.magenta : CSS.cyan, 'right', 800);

    // Bars and attitude, bottom.
    const by = H - 92;
    bar(ctx, 20, by, 220, 14, h.fuel, h.fuel < 0.2 ? CSS.red : CSS.amber, h.cargo ? 'FUEL' : 'FUEL', `${Math.round(h.fuel * 100)}%`);
    bar(ctx, 250, by, 220, 14, h.hull, h.hull < 0.35 ? CSS.red : CSS.lime, h.cargo ? 'HULL / CARGO' : 'HULL', `${Math.round(h.hull * 100)}%`);
    bar(ctx, 20, by - 50, 220, 8, h.throttle, CSS.cyan, 'THROTTLE', `${Math.round(h.throttle * 100)}%`);
    attitude(ctx, W - 100, H - 112, 70, h.pitch, h.bank);
    beatMeter(ctx, W / 2, H - 70, h.beatIndex, h.phase, h.pulse, h.inZone);

    if (h.stallWarn && Math.floor(h.time * 4) % 2 === 0) {
      panel(ctx, W / 2 - 80, H * 0.62, 160, 40, CSS.red);
      text(ctx, h.stall ? 'STALL' : 'STALL WARNING', W / 2, H * 0.62 + 20, 20, CSS.red, 'center', 900);
    }
    if (h.fuel <= 0.001) text(ctx, 'FUEL EMPTY: GLIDE', W / 2, H * 0.68, 18, CSS.red, 'center', 900);
    if (h.landing) landingDisplay(ctx, W, H, h.landing, h.landingInfo);
    if (h.nextRing) {
      // Off-screen arrow toward the next ring.
      const { sx, sy, onScreen } = h.nextRing;
      if (!onScreen) {
        const ang = Math.atan2(sy - H / 2, sx - W / 2);
        const rx = W / 2 + Math.cos(ang) * Math.min(W, H) * 0.3, ry = H / 2 + Math.sin(ang) * Math.min(W, H) * 0.3;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(ang);
        glow(ctx, CSS.magenta, 12);
        ctx.fillStyle = CSS.magenta;
        ctx.beginPath();
        ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-8, 10);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.strokeStyle = CSS.magenta;
        glow(ctx, CSS.magenta, 10);
        ctx.lineWidth = 2;
        const s = 10;
        ctx.beginPath();
        ctx.moveTo(sx - s * 2, sy - s); ctx.lineTo(sx - s * 2, sy - s * 2); ctx.lineTo(sx - s, sy - s * 2);
        ctx.moveTo(sx + s * 2, sy - s); ctx.lineTo(sx + s * 2, sy - s * 2); ctx.lineTo(sx + s, sy - s * 2);
        ctx.moveTo(sx - s * 2, sy + s); ctx.lineTo(sx - s * 2, sy + s * 2); ctx.lineTo(sx - s, sy + s * 2);
        ctx.moveTo(sx + s * 2, sy + s); ctx.lineTo(sx + s * 2, sy + s * 2); ctx.lineTo(sx + s, sy + s * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        text(ctx, `${Math.round(h.nextRing.dist)} m`, sx, sy + s * 2 + 14, 12, CSS.magenta, 'center', 800);
      }
    }
    if (h.flightPath) flightPathMarker(ctx, h.flightPath.sx, h.flightPath.sy);
    // Centre popups: PERFECT / GOOD / MISS.
    for (const p of h.popups) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      const size = p.size * (1 + (1 - a) * 0.25);
      text(ctx, p.text, W / 2, H * 0.3 - (1 - a) * 30 + p.row * 40, size, p.color, 'center', 900);
      ctx.globalAlpha = 1;
    }
  }

  return { draw, ctx };
}
