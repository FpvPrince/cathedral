#!/usr/bin/env node
// A gothic cathedral in your terminal. Real 3D: every cell is a ray of light traced through stone and stained glass.
'use strict';
const os = require('os');
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');

// ------------------------------------------------------------------ the building
// x: left and right, y: up, z: towards the rose window. One unit is about a metre.
const BAY = 8, BAYS = 12, START = -5, END = BAY * BAYS + 4;
const ROSE_Y = 10.4, ROSE_R = 4.7;
const SUN = [0.56, 0.80, 0.21]; // where the moon stands, behind the windows on the right
const { abs, min, max, sqrt, floor, round, sin, cos, exp, hypot, atan2, PI } = Math;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (a, b) => { const n = sin(a * 127.1 + b * 311.7) * 43758.5453; return n - floor(n); };

// Distance to a pointed arch opening of half width w that starts to bend at height h. Negative inside.
function arch(u, v, w, h, c) {
  if (u < 0) u = -u;
  if (v <= h) return u - w;
  const a = u + c, b = v - h;
  return sqrt(a * a + b * b) - w - c;
}

// The figures in hoods. Only those close to the current bundle of rays are listed in `list`.
const CROWD = (BAYS - 1) * 2;
const FX = new Float64Array(CROWD), FZ = new Float64Array(CROWD), FS = new Float64Array(CROWD), FC = new Float64Array(CROWD), FR = new Float64Array(CROWD), FL = new Float64Array(CROWD);
const list = new Int32Array(CROWD); let near = 0;
function figures(x, y, z, best) { // nothing further away than `best` matters
  for (let i = 0; i < near; i++) {
    const m = list[i], mx = x - FX[m], mz = z - FZ[m], r2 = mx * mx + mz * mz;
    if (r2 > (best + 1.15) * (best + 1.15)) continue;
    const r = sqrt(r2);
    if (r > 1.6) { if (r - 1.15 < best) best = r - 1.15; continue; }
    const fold = y < 1.3 && r < 0.6 ? 0.03 * sin(atan2(mz, mx) * 9) * smooth(1.3, 0.3, y) : 0, sh = y - 1.24;
    const lx = mx - FL[m] * max(0, y - 1.35) * FC[m], lz = mz + FL[m] * max(0, y - 1.35) * FS[m], hr = sqrt(lx * lx + lz * lz), hy = y - 1.62; // the head leans
    let d = max(r - (0.47 - y * 0.13 + fold), y - 1.28);
    d = min(d, sqrt(mx * mx + mz * mz + sh * sh * 2.4) - 0.36, max(hr - 0.25 * (1 - smooth(0.02, 0.5, hy) * 0.95), -hy - 0.36, hy - 0.46));
    if (FR[m] > 0.02 && y > 0.75 && y < 1.75) { // arms in wide sleeves
      const side = abs(mx * FC[m] - mz * FS[m]), ahead = mx * FS[m] + mz * FC[m], len = 0.62 * FR[m];
      const t = clamp(ahead / len, 0, 1), ax = side - 0.3 + 0.1 * t, ay = y - 1.14 - 0.1 * t * FR[m], az = ahead - t * len;
      d = min(d, sqrt(ax * ax + ay * ay * 0.75 + az * az) - 0.07 - 0.03 * t);
      const f = side - 0.2, i = clamp(round(f / 0.042), -1.5, 1.5), g = clamp((ahead - len) / 0.3, 0, 1); // long crooked fingers
      const gx = f - i * (0.042 + 0.028 * g), gy = y - 1.24 - 0.1 * sin(g * 2.6) + 0.06 * g, gz = ahead - len - 0.3 * g;
      d = min(d, sqrt(gx * gx + gy * gy + gz * gz) - 0.021 + 0.009 * g);
    }
    d *= 0.72;
    if (d < best) best = d;
  }
  return best;
}

// Distance from a point to the nearest surface. Empty space is carved out of solid stone.
function map(x, y, z) {
  const ax = x < 0 ? -x : x;
  const k = round(z / BAY), zb = z - k * BAY;              // from the nearest pair of columns
  const azb = zb < 0 ? -zb : zb, zc = BAY / 2 - azb;       // from the middle of the bay

  // The nave: a long pointed vault crossed by another one in every bay, with ribs where they meet.
  const nave = arch(ax, y, 5, 10, 2.5);
  let room = nave;
  if (y > 8) {
    const cross = max(arch(zc, y, 4, 10, 4.25), ax - 5.05);
    const seam = abs(nave - cross);
    room = min(nave, cross);
    if (seam < 0.3) room += (0.3 - seam) * 0.75;
    if (azb < 0.45) room = max(room, nave + min(0.3, (0.45 - azb) * 1.5));
    const window = max(arch(zc, y, 1.7, 12.2, 1.5), 10.2 - y, ax - 5.5);
    if (window < room) room = window;
  }
  if (ax > 3.5) {
    const aisle = arch(ax - 7.7, y, 2.0, 5.0, 1.6);
    const arcade = max(arch(zc, y, 3.35, 4.4, 2.4), abs(ax - 5.3) - 1.4);
    room = min(room, aisle, arcade);
    if (ax > 8) room = min(room, max(arch(zc, y, 1.15, 4.6, 1.1), 2.0 - y, ax - 10.1));
  }
  room = max(room, START - z, z - END);
  let d = min(-room, y);

  // Clustered columns, with a base, a capital and thin shafts that run up to the vault.
  if (ax > 2.6 && ax < 7.5 && azb < 2.5 && k >= 0 && k <= BAYS) {
    const swell = max(0, 0.5 - y) * 0.5 + max(0, 0.16 - abs(y - 4.5)) * 0.9 + max(0, 0.16 - abs(y - 10)) * 0.9;
    const cx = ax - 5.3;
    let c = sqrt(cx * cx + zb * zb) - 0.74;
    const fx = ax - 4.42, gx = ax - 4.68, gz = azb - 0.46;
    c = min(c, sqrt(fx * fx + zb * zb) - 0.2, sqrt(gx * gx + gz * gz) - 0.15) - swell;
    if (c < d) d = c;
    // Iron bowl of the torch.
    if (y > 2.9 && y < 5) { const tx = ax - 3.95, ty = y - 3.75; d = min(d, max(sqrt(tx * tx + ty * ty + zb * zb) - 0.2, ty - 0.02)); }
  }
  if (near && y < 3.4) { const f = figures(x, y, z, d); if (f < d) d = f; }
  // The altar under the rose.
  if (z > END - 8) {
    const a = max(abs(x) - 1.7, abs(y - 0.6) - 0.6, abs(z - END + 4) - 0.7);
    const steps = max(abs(x) - 3.4 - 0.9 * (y < 0.16 ? 1 : 0), y - (y < 0.16 ? 0.16 : 0.32), END - 5.6 - 0.5 * (y < 0.16 ? 1 : 0) - z);
    d = min(d, a, steps * 0.9);
  }
  return d;
}

// ------------------------------------------------------------------ light
const HOURS = [
  { name: 'midnight', moon: [0.75, 1.05, 2.0], fog: [0.016, 0.026, 0.058], fire: [2.3, 0.98, 0.28], eyes: [2.4, 1.1, 0.15],
    glass: [[0.10, 0.25, 1.0], [0.85, 0.08, 0.16], [0.15, 0.65, 0.95], [0.95, 0.65, 0.16], [0.45, 0.14, 0.9]] },
  { name: 'blood moon', moon: [2.3, 0.50, 0.38], fog: [0.050, 0.012, 0.016], fire: [2.1, 0.75, 0.2], eyes: [0.5, 2.0, 2.6],
    glass: [[1.0, 0.06, 0.05], [0.95, 0.30, 0.06], [0.6, 0.02, 0.12], [1.0, 0.62, 0.18], [0.45, 0.05, 0.35]] },
  { name: 'golden dawn', moon: [2.3, 1.55, 0.85], fog: [0.062, 0.042, 0.030], fire: [1.9, 0.85, 0.25], eyes: [2.2, 2.0, 1.4],
    glass: [[1.0, 0.60, 0.12], [1.0, 0.36, 0.10], [0.95, 0.24, 0.22], [1.0, 0.82, 0.40], [0.12, 0.45, 0.75]] },
];
let hour = HOURS[0], time = 0, pixel = 0.01;
let gr = 0, gg = 0, gb = 0; // colour returned by the glass functions
let lr = 0, lg = 0, lb = 0; // colour returned by shade

let blur = 0; // how wide one pixel is at the surface
// Leaded panes: little diamonds of colour around a golden medallion.
function pane(u, y, mid, bay, fine) {
  bay += 15; // the first window is before the first column, so keep the number positive
  const a = u * 0.95 + y * 0.62 + 50, b = u * 0.95 - y * 0.62 + 50, ia = floor(a), ib = floor(b);
  const r = sqrt(u * u + (y - mid) * (y - mid));
  let c, v = 0.75 + 0.6 * hash(ia + bay * 3, ib);
  if (r < 0.62) { c = hour.glass[3]; v = 1.5; } else if (r < 0.95) { c = hour.glass[(bay + 1) % 5]; v = 1.2; } else c = hour.glass[floor(hash(ia, ib + bay * 7) * 4.99)];
  if (fine) {
    const fa = a - ia, fb = b - ib, lead = min(fa, 1 - fa, fb, 1 - fb);
    if ((r > 0.95 && lead < 0.07) || abs(r - 0.62) < 0.05 || abs(r - 0.95) < 0.05 || abs(u) < 0.06) v *= 0.1;
  }
  const soft = smooth(0.25, 0.9, blur); // from far away the panes melt together
  if (soft > 0) {
    const m = r < 0.95 ? hour.glass[3] : hour.glass[(bay + (y > mid ? 0 : 1)) % 3];
    gr = c[0] * v * (1 - soft) + m[0] * 0.8 * soft; gg = c[1] * v * (1 - soft) + m[1] * 0.8 * soft; gb = c[2] * v * (1 - soft) + m[2] * 0.8 * soft;
  } else { gr = c[0] * v; gg = c[1] * v; gb = c[2] * v; }
}

// The great rose window at the end of the nave.
function rose(x, y) {
  const dy = y - ROSE_Y, r = sqrt(x * x + dy * dy) / ROSE_R;
  gr = gg = gb = 0;
  if (r > 1) return;
  let a = atan2(dy, x) + time * 0.04, n = 12, i, c, v = 1, edge;
  if (r < 0.17) { c = hour.glass[3]; v = 2.1; edge = 0.17 - r; }
  else if (r < 0.56) {
    a = a * n / (2 * PI); i = floor(a); const f = abs(a - i - 0.5) * 2;                  // petals
    const petal = (1 - f) * 0.2 - abs(r - 0.36) * 0.35 + 0.05;
    c = hour.glass[((i % 2) + 2) % 2]; v = petal > 0 ? 1.7 : 0.5; edge = min(abs(petal) * 0.7, 0.56 - r, r - 0.17);
  } else if (r < 0.9) {
    a = a * n / (2 * PI) + 0.5; i = floor(a); const u = (a - i - 0.5) * 0.38, w = r - 0.73, q = sqrt(u * u + w * w); // ring of circles
    if (q < 0.075) { c = hour.glass[3]; v = 1.9; } else { c = hour.glass[q < 0.145 ? (((i % 3) + 3) % 3) : 4]; v = q < 0.145 ? 1.5 : 0.6; }
    edge = min(abs(q - 0.145), abs(q - 0.075), 0.9 - r, r - 0.56);
  } else { c = hour.glass[0]; v = 0.8; edge = min(1 - r, r - 0.9); }
  v *= 1 - 0.92 * smooth(0.011 + blur * 0.12, 0.011 - blur * 0.12 - 1e-6, edge) * smooth(0.9, 0.2, blur);
  gr = c[0] * v; gg = c[1] * v; gb = c[2] * v;
}

// How much coloured moonlight reaches a point in the nave through the upper windows on the right.
function moonlight(x, y, z, fine) {
  gr = gg = gb = 0;
  if (x < -5 || x > 5) return 0;
  const s = (5.3 - x) / SUN[0], wy = y + SUN[1] * s;
  if (wy < 10.2 || wy > 15.1) return 0;
  const wz = z + SUN[2] * s, bay = floor(wz / BAY), u = wz - (bay + 0.5) * BAY;
  if (bay < 0 || bay >= BAYS) return 0;
  const m = smooth(0.02, -0.22, arch(u, wy, 1.7, 12.2, 1.5)) * smooth(10.2, 10.5, wy);
  if (m <= 0) return 0;
  if (fine) pane(u, wy, 12.2, bay, true);
  else {
    const a = hour.glass[bay % 3], b = hour.glass[(bay + 1) % 5], t = smooth(10.5, 14.5, wy);
    gr = a[0] + (b[0] - a[0]) * t + 0.18; gg = a[1] + (b[1] - a[1]) * t + 0.18; gb = a[2] + (b[2] - a[2]) * t + 0.18;
  }
  gr *= hour.moon[0] * m; gg *= hour.moon[1] * m; gb *= hour.moon[2] * m;
  return m;
}

let eyeX = 0, eyeZ = 0;
const FLAME = new Float64Array((BAYS + 1) * 2);
const flame = (k, s) => FLAME[k * 2 + (s > 0 ? 1 : 0)];
const flicker = (k, s) => 0.8 + 0.2 * sin(time * 9.1 + k * 5.3 + s) * sin(time * 5.7 + k * 3.1) + 0.08 * sin(time * 23 + k * 7 + s * 2);

// Colour of the surface at p. `far` skips the fine work for reflections.
function shade(x, y, z, t, dx, dy, dz, far) {
  const ax = abs(x), side = x < 0 ? -1 : 1, k = round(z / BAY), zb = z - k * BAY, bay = floor(z / BAY), u = z - (bay + 0.5) * BAY;
  blur = t * pixel;
  // Glass shines on its own.
  if (z > END - 0.06) {
    const r = hypot(x, y - ROSE_Y);
    if (r < ROSE_R) { rose(x, y); lr = gr * 1.45; lg = gg * 1.45; lb = gb * 1.45; return; }
    const i = round(x / 1.9);
    if (abs(i) < 2 && y > 1.8 && arch(x - i * 1.9, y, 0.6, 3.6, 0.6) < 0) { pane((x - i * 1.9) * 1.6, y, 3.4, i + 5, !far); lr = gr * 1.6; lg = gg * 1.6; lb = gb * 1.6; return; }
  }
  if ((ax > 5.42 && y > 10.2) || ax > 10.02) {
    const high = y > 8, lit = (side > 0 ? 1.15 : 0.42) * (high ? 1 : 0.9);
    pane(u, y, high ? 12.2 : 4.3, bay + (side > 0 ? 0 : 3), !far && t < 60);
    lr = gr * lit * (0.6 + hour.moon[0] * 0.5); lg = gg * lit * (0.6 + hour.moon[1] * 0.5); lb = gb * lit * (0.6 + hour.moon[2] * 0.5);
    return;
  }

  // The normal, from how the distance changes around the point.
  const e = 0.002 + t * 0.0012;
  const a = map(x + e, y - e, z - e), b = map(x - e, y - e, z + e), c = map(x - e, y + e, z - e), d = map(x + e, y + e, z + e);
  let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
  const nl = 1 / (sqrt(nx * nx + ny * ny + nz * nz) + 1e-9); nx *= nl; ny *= nl; nz *= nl;

  let ar = 0.30, ag = 0.285, ab = 0.285, ao = 1;
  const floorHit = y < 0.004;
  const monk = near > 0 && !floorHit && y < 2.2 && figures(x, y, z, 1e6) < 0.012 + t * 0.002;
  if (floorHit) {
    const ix = floor(x / 1.25 + 100), iz = floor(z / 1.25 + 100), fx = x / 1.25 + 100 - ix, fz = z / 1.25 + 100 - iz;
    const dark = (ix + iz) & 1, v = (dark ? 0.1 : 0.42) * (0.8 + 0.4 * hash(ix, iz)) * (min(fx, fz, 1 - fx, 1 - fz) < 0.025 && t < 22 ? 0.4 : 1);
    ar = v; ag = v * 0.95; ab = v * 0.94;
    if (ax < 1.25) { ar = 0.26; ag = 0.018; ab = 0.028; if (ax > 1.08) { ar = 0.5; ag = 0.33; ab = 0.1; } } // the carpet
  } else if (monk) { ar = 0.055; ag = 0.04; ab = 0.05; }
  else if (z > END - 4.9 && ax < 1.8 && y < 1.3) { ar = 0.5; ag = 0.42; ab = 0.3; }
  else if (t < 34 && !far) { // courses of stone
    const row = floor(y / 0.62), along = abs(nx) > 0.6 ? z : x, w = along / 1.35 + (row & 1) * 0.5, i = floor(w), fy = y / 0.62 - row, fw = w - i;
    const v = (0.72 + 0.5 * hash(i + 31, row)) * (fy < 0.05 || fw < 0.025 ? 0.7 : 1), fade = smooth(30, 8, t);
    const m = 1 + (v - 1) * fade; ar *= m; ag *= m; ab *= m;
  }
  if (!far) ao = clamp(0.25 + 0.35 * map(x + nx * 0.35, y + ny * 0.35, z + nz * 0.35) / 0.35 + 0.40 * map(x + nx * 1.3, y + ny * 1.3, z + nz * 1.3) / 1.3, 0.12, 1);

  // Night air, a little lighter from above.
  let r = (0.10 + 0.05 * ny) * hour.moon[0] * 0.34 * ao, g = (0.10 + 0.05 * ny) * hour.moon[1] * 0.34 * ao, bl = (0.10 + 0.05 * ny) * hour.moon[2] * 0.34 * ao;

  // Torches on the nearest columns.
  let fire = 0;
  for (let q = k - 1; q <= k + 1; q++) {
    if (q < 0 || q > BAYS) continue;
    for (let s = -1; s <= 1; s += 2) {
      const px = s * 3.85 - x, py = 4.25 - y, pz = q * BAY - z, d2 = px * px + py * py + pz * pz;
      if (d2 > 170) continue;
      const di = 1 / sqrt(d2), nd = (nx * px + ny * py + nz * pz) * di;
      fire += (max(0, nd) * 0.9 + 0.1) * flame(q, s) * 7.2 / (1 + d2 * 0.95) * (ax > 5.6 && s * x > 0 ? 0.6 : 1);
    }
  }
  fire *= 0.35 + 0.65 * ao;
  r += hour.fire[0] * fire; g += hour.fire[1] * fire; bl += hour.fire[2] * fire;

  // Pools of coloured light under the windows.
  const nm = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
  if (nm > 0 && moonlight(x + nx * 0.02, y + ny * 0.02, z, !far && t < 40)) { const v = nm * 2.6; r += gr * v; g += gg * v; bl += gb * v; }

  // The rose lights whatever faces it.
  { const px = -x, py = ROSE_Y - y, pz = END - z, di = 1 / sqrt(px * px + py * py + pz * pz), nd = (nx * px + ny * py + nz * pz) * di;
    if (nd > 0) { const v = nd * 1.5 / (1 + 1 / (di * di) / 170) * ao; r += v * (hour.glass[0][0] * 0.6 + 0.35); g += v * (hour.glass[0][1] * 0.6 + 0.3); bl += v * (hour.glass[0][2] * 0.6 + 0.35); } }

  lr = ar * r; lg = ag * g; lb = ab * bl;
  if (monk) {
    let m = list[0], best = 1e9;
    for (let i = 0; i < near; i++) { const q = hypot(x - FX[list[i]], z - FZ[list[i]]); if (q < best) { best = q; m = list[i]; } }
    if (best > 0.7 && y > 1.1) { lr = r * 0.2; lg = g * 0.175; lb = bl * 0.16; } // pale hands
    else if (y > 1.38 && y < 1.9) { // nothing but shadow under the hood
      const vx = eyeX - FX[m], vz = eyeZ - FZ[m], vl = 1 / (hypot(vx, vz) + 1e-9);
      if ((nx * vx + nz * vz) * vl > 0.35) { lr *= 0.04; lg *= 0.04; lb *= 0.04; }
    }
  }
}

function march(ox, oy, oz, dx, dy, dz, from, steps, limit) {
  let t = from;
  for (let i = 0; i < steps; i++) {
    const d = map(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d < 0.0012 * t + 0.0015) break;
    t += d * 0.96;
    if (t > limit) return limit;
  }
  if (dy < 0 && oy + dy * t < 0.0015 * t + 0.01) { const q = -oy / dy; if (abs(q - t) < 1 + t * 0.12) t = q; } // land exactly on the floor
  return t;
}

// ------------------------------------------------------------------ one ray
const eyes = new Float64Array(CROWD * 8); let pairs = 0, looks = 0; const look = new Int32Array(CROWD * 2); // x, y, z, brightness of every eye
function watchers(cam) {
  pairs = 0;
  for (let m = 0; m < CROWD; m++) {
    const dx = cam[0] - FX[m], dz = cam[2] - FZ[m], d = hypot(dx, dz), v = smooth(26, 8, d) * cam[12];
    if (v <= 0.01 || d < 0.3) continue;
    const blink = sin(time * 0.9 + m * 2.4) > 0.988 ? 0 : 1, vx = dx / d, vz = dz / d, pitch = clamp((cam[1] - 1.6) / d, -0.2, 0.7), lx = FL[m] * 0.27 * FC[m], lz = -FL[m] * 0.27 * FS[m];
    for (let q = -1; q <= 1; q += 2) {
      eyes[pairs++] = FX[m] + lx + vx * 0.27 - vz * 0.125 * q; eyes[pairs++] = 1.62 + pitch * 0.1 + FL[m] * 0.05 * q; eyes[pairs++] = FZ[m] + lz + vz * 0.27 + vx * 0.125 * q; eyes[pairs++] = v * blink;
    }
  }
}

// Light hanging in the air. Seen from a window, a ray is a straight line across the glass, so the lit part is found directly.
function shafts(ox, oy, oz, dx, dy, dz, t) {
  fr = fg = fb = 0;
  const i = 1 / SUN[0], a = oy + SUN[1] * (5.3 - ox) * i, b = dy - SUN[1] * dx * i, c = oz + SUN[2] * (5.3 - ox) * i, e = dz - SUN[2] * dx * i;
  let q0 = 0, q1 = t;
  if (abs(dx) > 1e-6) { const m = (-5 - ox) / dx, n = (5 - ox) / dx; q0 = max(q0, min(m, n)); q1 = min(q1, max(m, n)); } else if (abs(ox) > 5) return;
  if (abs(b) > 1e-6) { const m = (10.2 - a) / b, n = (15.1 - a) / b; q0 = max(q0, min(m, n)); q1 = min(q1, max(m, n)); } else if (a < 10.2 || a > 15.1) return;
  if (q1 <= q0) return;
  const z0 = c + e * q0, z1 = c + e * q1, k0 = max(0, floor(min(z0, z1) / BAY)), k1 = min(BAYS - 1, floor(max(z0, z1) / BAY));
  for (let k = k0; k <= k1; k++) {
    const mid = (k + 0.5) * BAY;
    let m = q0, n = q1;
    if (abs(e) > 1e-6) { const u = (mid - 1.7 - c) / e, v = (mid + 1.7 - c) / e; m = max(m, min(u, v)); n = min(n, max(u, v)); } else if (abs(c - mid) > 1.7) continue;
    if (n <= m) continue;
    const step = (n - m) / 5, p = hour.glass[k % 3], o = hour.glass[(k + 1) % 5];
    for (let j = 0; j < 5; j++) {
      const q = m + (j + 0.5) * step, wy = a + b * q;
      const v = smooth(0.1, -0.7, arch(c + e * q - mid, wy, 1.7, 12.2, 1.5)) * smooth(10.2, 10.9, wy) * exp(-q * 0.03) * step * 0.046, s = smooth(10.5, 14.5, wy);
      fr += (p[0] + (o[0] - p[0]) * s + white) * v; fg += (p[1] + (o[1] - p[1]) * s + white) * v; fb += (p[2] + (o[2] - p[2]) * s + white) * v;
    }
  }
  fr *= hour.moon[0]; fg *= hour.moon[1]; fb *= hour.moon[2];
}

let lamp = 1, white = 0.18; // a little plain moonlight in the coloured beams
let outR = 0, outG = 0, outB = 0, outT = 0;
function trace(ox, oy, oz, dx, dy, dz, from) {
  const limit = 110;
  let t = march(ox, oy, oz, dx, dy, dz, from, 90, limit);
  const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
  shade(x, y, z, t, dx, dy, dz, false);
  let r = lr, g = lg, b = lb;

  if (y < 0.02 && t < 60 && abs(x) > 1.25) { // polished marble mirrors the hall
    const wob = (hash(floor(x / 1.25 + 100), floor(z / 1.25 + 100)) - 0.5) * 0.014;
    const rt = march(x, 0.02, z, dx + wob, -dy, dz, 0.05, 44, 70), f = 0.14 + 0.62 * (1 - abs(dy)) ** 4;
    shade(x + (dx + wob) * rt, 0.02 - dy * rt, z + dz * rt, t + rt, dx, -dy, dz, true);
    const fade = exp(-rt * 0.018) * f;
    r += lr * fade; g += lg * fade; b += lb * fade;
    flames(x, 0.02, z, dx + wob, -dy, dz, rt, t);
    r += fr * f; g += fg * f; b += fb * f;
  }

  // Fog, and shafts of light hanging in it.
  const keep = exp(-t * 0.0165), fogged = 1 - keep;
  r = r * keep + hour.fog[0] * fogged; g = g * keep + hour.fog[1] * fogged; b = b * keep + hour.fog[2] * fogged;
  shafts(ox, oy, oz, dx, dy, dz, min(t, 60));
  r += fr; g += fg; b += fb;

  flames(ox, oy, oz, dx, dy, dz, t, 0);
  r += fr; g += fg; b += fb;

  // The rose glows through the haze.
  const pz = END - oz, tc = pz * dz + (ROSE_Y - oy) * dy - ox * dx;
  if (tc > 0) {
    const qx = ox + dx * tc, qy = oy + dy * tc - ROSE_Y, q2 = qx * qx + qy * qy, h = 0.5 * exp(-pz * 0.012) / (1 + q2 * 0.07) * min(1, t / tc);
    r += h * (hour.glass[0][0] * 0.5 + hour.glass[3][0] * 0.14); g += h * (hour.glass[0][1] * 0.5 + hour.glass[3][1] * 0.14); b += h * (hour.glass[0][2] * 0.5 + hour.glass[3][2] * 0.14);
  }
  for (let j = 0; j < looks; j++) {
    const i = look[j], px = eyes[i] - ox, py = eyes[i + 1] - oy, pz2 = eyes[i + 2] - oz, tc2 = px * dx + py * dy + pz2 * dz;
    if (tc2 < 0.2 || tc2 > t + 0.35) continue;
    const ex = px - dx * tc2, ey = (py - dy * tc2) * 1.5, ez = pz2 - dz * tc2, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 > 0.2) continue;
    const size = 0.00028 + tc2 * tc2 * 0.0000022, g0 = size / (d2 + size), h = eyes[i + 3] * (3.4 * g0 * g0 + 0.12 * g0) * (1 - d2 / 0.2);
    r += hour.eyes[0] * h; g += hour.eyes[1] * h; b += hour.eyes[2] * h;
  }
  outR = r; outG = g; outB = b; outT = t;
}

let fr = 0, fg = 0, fb = 0;
function flames(ox, oy, oz, dx, dy, dz, t, before) {
  fr = fg = fb = 0;
  const k0 = round(oz / BAY), dir = dz >= 0 ? 1 : -1;
  for (let i = -1; i < 9; i++) {
    const k = k0 + i * dir;
    if (k < 0 || k > BAYS) continue;
    for (let s = -1; s <= 1; s += 2) {
      const px = s * 3.92 - ox, py = 4.12 - oy, pz = k * BAY - oz, tc = px * dx + py * dy + pz * dz;
      if (tc < 0.1 || tc > t + 0.1) continue;
      let ex = px - dx * tc, ey = py - dy * tc, ez = pz - dz * tc;
      const r2 = ex * ex + ey * ey + ez * ez;
      if (r2 > 9) continue;
      const f = flame(k, s), keep = exp(-(tc + before) * 0.014), halo = 0.085 * f * keep * (1 / (r2 + 0.16) - 1 / 9.16);
      fr += hour.fire[0] * halo; fg += hour.fire[1] * halo; fb += hour.fire[2] * halo;
      const up = -ey + 0.16, tall = 0.78 * (0.75 + 0.35 * f); // a tongue of fire, licking to a point
      if (up > 0 && up < tall) {
        const q = up / tall, w = (0.21 * sqrt(q) * (1 - q) ** 0.8 * 1.75 + tc * 0.0009) * (0.9 + 0.2 * sin(time * 13 + up * 14 + k * 5));
        const lick = q * q * (0.16 * sin(time * 7.3 + k * 3 + s - up * 5) + 0.07 * sin(time * 17 + k - up * 11));
        ex += lick; ez += lick * 0.7; const e = sqrt(ex * ex + ez * ez) / (w + 0.004);
        if (e < 1) { const c = (1 - e * e) * keep * 2.6 * lamp, hot = (1 - e) * (1 - q * 0.8); fr += c * 1.5; fg += c * (0.32 + 1.0 * hot); fb += c * (0.03 + 0.75 * hot * hot); }
      }
    }
  }
}

// ------------------------------------------------------------------ a whole row of rays
const GAMMA = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) GAMMA[i] = round(255 * (i / 4095) ** (1 / 2.2));
const tone = v => { v = max(0, v) * 0.82; return GAMMA[min(4095, ((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14) * 4095) | 0)]; };

// view: 0-2 place, 3 yaw, 4 pitch, 5 roll, 6 time, 7 hour, 8 white, 9 aspect, 10 quality, 11 light, 12 eyes, then 5 numbers for every figure
const VIEW = 16 + CROWD * 5, LENS = 0.66, TILE = 8;
const dimmed = { moon: [0, 0, 0], fog: [0, 0, 0], fire: [0, 0, 0], eyes: null, glass: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] };
function setup(view) {
  time = view[6];
  const full = HOURS[view[7] | 0], l = view[11];
  for (let i = 0; i < 3; i++) { dimmed.moon[i] = full.moon[i] * l; dimmed.fog[i] = full.fog[i] * l; dimmed.fire[i] = full.fire[i] * l; for (let g = 0; g < 5; g++) dimmed.glass[g][i] = full.glass[g][i] * l; }
  white = 0.18 * l; lamp = l; dimmed.eyes = full.eyes; hour = dimmed; eyeX = view[0]; eyeZ = view[2];
  for (let k = 0; k <= BAYS; k++) for (let s = -1; s <= 1; s += 2) FLAME[k * 2 + (s > 0 ? 1 : 0)] = flicker(k, s);
  for (let m = 0, o = 16; m < CROWD; m++, o += 5) { FX[m] = view[o]; FZ[m] = view[o + 1]; FS[m] = sin(view[o + 2]); FC[m] = cos(view[o + 2]); FR[m] = view[o + 3]; FL[m] = view[o + 4]; }
  watchers(view);
}

const R = new Float64Array(3);
function aim(view, w, h, px, py) { // direction of the ray through a point of the picture
  const u0 = (px - w / 2) / (w / 2) * LENS * view[9], v0 = (h / 2 - py) / (h / 2) * LENS, cr = cos(view[5]), sr = sin(view[5]), u = u0 * cr - v0 * sr, v = u0 * sr + v0 * cr;
  const cp = cos(view[4]), sp = sin(view[4]), cy = cos(view[3]), sy = sin(view[3]);
  const y = v * cp + sp, z = cp - v * sp, l = 1 / sqrt(u * u + y * y + z * z);
  R[0] = (u * cy + z * sy) * l; R[1] = y * l; R[2] = (z * cy - u * sy) * l;
}
const starts = new Float64Array(4096), lists = Array.from({ length: 4096 }, () => new Int32Array(CROWD * 3 + 2));

// Trace the rows of one band. First a thick ray per tile finds the empty space that all its thin rays can skip.
function renderBand(view, w, h, band, color, depth) {
  const x0 = view[0], y0 = view[1], z0 = view[2], flash = view[8], many = view[10] || 1, top = band * TILE, bottom = min(h, top + TILE), tiles = Math.ceil(w / TILE);
  pixel = LENS * 2 / h;
  const wide = hypot(TILE / w * LENS * view[9], TILE / h * LENS) * 1.08;
  for (let i = 0; i < tiles; i++) {
    aim(view, w, h, min(w, i * TILE + TILE / 2), top + TILE / 2);
    const dx = R[0], dy = R[1], dz = R[2], flat = hypot(dx, dz) + 1e-9, mine = lists[i]; near = 0;
    for (let m = 0; m < CROWD; m++) {
      const px = FX[m] - x0, pz = FZ[m] - z0, t = (px * dx + pz * dz) / flat, d = abs(px * dz - pz * dx) / flat;
      if (t > -1.7 && t < 75 && (d < 1.7 + wide * max(0, t) / flat * 1.2 || hypot(px, pz) < 1.7)) list[near++] = m;
    }
    mine[CROWD] = near; for (let m = 0; m < near; m++) mine[m] = list[m];
    looks = 0;
    for (let q = 0; q < pairs; q += 4) { const a = eyes[q] - x0, b = eyes[q + 1] - y0, c = eyes[q + 2] - z0, t = a * dx + b * dy + c * dz; if (t > 0 && hypot(a - dx * t, b - dy * t, c - dz * t) < 0.46 + wide * t) look[looks++] = q; }
    mine[CROWD + 1] = looks; for (let q = 0; q < looks; q++) mine[CROWD + 2 + q] = look[q];
    let t = 0.02;
    for (let n = 0; n < 60 && t < 100; n++) { const free = map(x0 + dx * t, y0 + dy * t, z0 + dz * t) * 0.96 - wide * t; if (free < 0.015) break; t += free; }
    starts[i] = max(0.02, t - 0.01);
  }
  const ray = (i, row, jx, jy) => {
    const tile = (i / TILE) | 0; aim(view, w, h, i + jx, row + jy); trace(x0, y0, z0, R[0], R[1], R[2], starts[tile]);
    const u = (i + jx) / w * 2 - 1, v = (row + jy) / h * 2 - 1, dim = 1 - 0.5 * (u * u + v * v);
    outR = tone(outR * dim + flash * 1.9); outG = tone(outG * dim + flash * 1.75); outB = tone(outB * dim + flash * 1.55);
  };
  const use = i => { const mine = lists[i]; near = mine[CROWD]; for (let m = 0; m < near; m++) list[m] = mine[m]; looks = mine[CROWD + 1]; for (let q = 0; q < looks; q++) look[q] = mine[CROWD + 2 + q]; };
  for (let i = 0; i < tiles; i++) {
    use(i);
    for (let row = top; row < bottom; row++) for (let x = i * TILE; x < min(w, (i + 1) * TILE); x++) {
      ray(x, row, 0.5, 0.5); const o = row * w + x;
      color[o * 3] = outR; color[o * 3 + 1] = outG; color[o * 3 + 2] = outB; depth[o] = outT;
    }
  }
  if (many < 2) return;
  // Where neighbours differ there is an edge: send more rays there and average.
  const limit = many > 2 ? 14 : 30, extra = many > 2 ? 4 : 2, lum = o => color[o * 3] * 0.3 + color[o * 3 + 1] * 0.5 + color[o * 3 + 2] * 0.2;
  if (marks.length < w * TILE) marks = new Uint8Array(w * TILE);
  for (let row = top; row < bottom; row++) for (let x = 0; x < w; x++) {
    const o = row * w + x, l = lum(o);
    marks[(row - top) * w + x] = (x > 0 && abs(lum(o - 1) - l) > limit) || (x < w - 1 && abs(lum(o + 1) - l) > limit) || (row > top && abs(lum(o - w) - l) > limit) || (row < bottom - 1 && abs(lum(o + w) - l) > limit) ? 1 : 0;
  }
  for (let i = 0; i < tiles; i++) {
    use(i);
    for (let row = top; row < bottom; row++) for (let x = i * TILE; x < min(w, (i + 1) * TILE); x++) {
      if (!marks[(row - top) * w + x]) continue;
      const o = (row * w + x) * 3; let r = color[o], g = color[o + 1], b = color[o + 2];
      for (let n = 0; n < extra; n++) { ray(x, row, extra === 2 ? 0.2 + n * 0.6 : JX[n], extra === 2 ? 0.25 + n * 0.5 : JY[n]); r += outR; g += outG; b += outB; }
      color[o] = r / (extra + 1); color[o + 1] = g / (extra + 1); color[o + 2] = b / (extra + 1);
    }
  }
}
let marks = new Uint8Array(0);
const JX = [0.375, 0.875, 0.125, 0.625], JY = [0.125, 0.375, 0.625, 0.875];

// ------------------------------------------------------------------ the flight
// Along the nave, through the aisle, back. A stop. A look over the shoulder. Then up under the vault and through the rose.
//             second  x     y     z     yaw    pitch
const T2 = PI * 2;
const PATH = [[0, 0, 1.1, -2.4, 0, 0.34], [3, 0, 1.5, 4.8, 0, 0.22], [6.5, 0.3, 1.9, 12, 0.05, 0.12], [9.5, 0, 2.1, 19, -0.18, 0.06], [12, -1.3, 2.2, 24.8, -0.50, 0.06],
  [13.5, -5.0, 2.3, 28, -0.45, 0.08], [16, -7.7, 2.4, 33, 0.06, 0.10], [19, -7.7, 2.3, 39.2, 0.46, 0.08], [21, -5.4, 2.2, 43.6, 0.66, 0.08], [22.5, -1.2, 2.1, 46.8, 0.40, 0.05],
  [24.5, 0, 1.9, 51, 0.02, 0.03], [26, 0, 1.85, 52.5, 0, 0.02], [27, 0, 1.85, 52.5, 0, 0.02], [28.3, 0, 1.85, 52.5, PI, 0.0], [31, 0, 1.85, 52.5, PI + 0.06, 0.0], [32, 0, 1.85, 52.5, T2, 0.0],
  [36, 0, 1.85, 52.5, T2, 0.0], [37, 0, 3.6, 52.5, T2, -0.5], [38.5, 0, 6.2, 54.5, T2, -0.42], [41.5, 0.6, 10.2, 62, T2 - 0.08, -0.30], [45, -0.4, 13, 74, T2 + 0.03, -0.26],
  [48, -0.2, 11.8, 82, T2 + 0.02, -0.06], [51, 0, 10.6, 90, T2, 0], [53.5, 0, 10.4, 96, T2, 0], [56, 0, 10.4, 101, T2, 0]];
const TOUR = 56, DARK = 33.2; // seconds from the door to the rose; when the lights fail

function along(t, i) { // smooth, and never past a point where the camera rests
  const n = PATH.length - 1; let k = 0; while (k < n - 1 && PATH[k + 1][0] <= t) k++;
  const slope = j => (PATH[j + 1][i] - PATH[j][i]) / (PATH[j + 1][0] - PATH[j][0]);
  const bend = j => { if (j === 0) return slope(0); if (j === n) return slope(n - 1); const a = slope(j - 1), b = slope(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = PATH[k + 1][0] - PATH[k][0], u = clamp((t - PATH[k][0]) / h, 0, 1), v = 1 - u;
  return PATH[k][i] * (1 + 2 * u) * v * v + bend(k) * h * u * v * v + PATH[k + 1][i] * u * u * (3 - 2 * u) - bend(k + 1) * h * u * u * v;
}
function flight(s) { // s: 0..1
  const t = s * TOUR, yaw = along(t, 4), turning = t > 26 && t < 33;
  return [along(t, 1), along(t, 2), along(t, 3), yaw, along(t, 5), turning ? 0 : clamp((along(min(TOUR, t + 0.9), 4) - yaw) * -0.35, -0.16, 0.16) * smooth(26, 23, t) + (t > 33 ? clamp((along(min(TOUR, t + 0.9), 4) - yaw) * -0.35, -0.16, 0.16) : 0)];
}

// ------------------------------------------------------------------ they move when you do not look
function makeCrowd() {
  const all = [];
  for (let k = 1; k < BAYS; k++) for (let s = -1; s <= 1; s += 2) all.push({ hx: s * 3.2, hz: k * BAY, x: s * 3.2, z: k * BAY, yaw: s * -PI / 2, reach: 0, lean: 0, side: s, bold: hash(k, s) });
  return all;
}
function visible(cam, aspect, x, z) { // can any part of someone standing there be seen?
  const cy = cos(cam[3]), sy = sin(cam[3]), cp = cos(cam[4]), sp = sin(cam[4]), dx = x - cam[0], dz = z - cam[2], d = hypot(dx, dz);
  if (d < 0.6) return true;
  const px = -dz / d, pz = dx / d; let framed = false;
  for (let side = -1; side <= 1 && !framed; side++) for (let y = 0.1; y < 2.3; y += 0.7) {
    const a = dx + px * side * 0.9, c = dz + pz * side * 0.9, b = y - cam[1], f = a * sy + c * cy, depth = f * cp + b * sp;
    if (depth > 0.05 && abs(a * cy - c * sy) / depth < LENS * aspect * 1.12 && abs(b * cp - f * sp) / depth < LENS * 1.12) { framed = true; break; }
  }
  if (!framed) return false;
  for (let side = -1; side <= 1; side++) for (let y = 0.5; y < 2.2; y += 0.7) { // something solid in between?
    let a = dx + px * side * 0.55, b = y - cam[1], c = dz + pz * side * 0.55; const l = hypot(a, b, c); a /= l; b /= l; c /= l;
    let t = 0.05; while (t < l) { const q = map(cam[0] + a * t, cam[1] + b * t, cam[2] + c * t); if (q < 0.01) break; t += max(q, 0.02); }
    if (t >= l) return true;
  }
  return false;
}
// One step of everybody. `blind` means the lights are out and nobody can see a thing.
function creep(crowd, cam, aspect, dt, blind, gap, path, until) {
  near = 0; // look at the bare building
  for (const m of crowd) {
    const dx = cam[0] - m.x, dz = cam[2] - m.z, d = hypot(dx, dz);
    if (d > 60 || cam[1] > 5 || m.hz > until) continue;
    if (!blind && visible(cam, aspect, m.x, m.z)) continue;
    m.yaw = atan2(dx, dz); m.reach = smooth(5.5, 2.4, d); m.lean = (m.bold - 0.5) * 0.9 * smooth(9, 3, d);
    const want = gap + m.bold * 0.9; if (d <= want) continue;
    const step = min(d - want, dt * (blind ? 8 : 3 + m.bold * 1.5 + d * 0.2));
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const a = m.yaw + turn * m.side, x = m.x + sin(a) * step, z = m.z + cos(a) * step;
      if (map(x, 0.9, z) < 0.45 || (!blind && visible(cam, aspect, x, z))) continue;
      if (crowd.some(o => o !== m && hypot(o.x - x, o.z - z) < 0.95 && hypot(o.x - x, o.z - z) < hypot(o.x - m.x, o.z - m.z))) continue;
      if (path && path.some(p => hypot(p[0] - x, p[1] - z) < 1.7)) continue;
      m.x = x; m.z = z; break;
    }
  }
}
// The lights stutter, go out, and come back. Returns [light, eyes] for a moment of that, 0 to 2.4 seconds.
const OUT = 2.4;
function failing(t) {
  if (t < 0 || t > OUT) return [1, 1];
  if (t < 0.45) return [sin(t * 70) > -0.2 ? 0.75 : 0.12, 1];
  if (t < 1.35) return [0, 1.5];       // only the eyes are left
  if (t < 2.05) return [0, 0];         // and then not even those
  return [t < 2.15 ? 1.15 : 0.9 + 0.1 * sin(t * 60), 1];
}
const hidden = t => t > 1.4 && t < 2.0;

function whiteness(s) { return smooth(0.965, 0.998, s) * 2.2 + smooth(0.03, 0, s) * 1.6; }

// Everything that happens in the cathedral over time, apart from the keys.
function makeStory(calm) {
  const self = { crowd: makeCrowd(), dark: -1, light: 1, eyes: 1, wait: 12, home: false };
  const goHome = () => { for (const m of self.crowd) { m.x = m.hx; m.z = m.hz; m.reach = m.lean = 0; m.yaw = m.side * -PI / 2; } };
  self.reset = () => { goHome(); self.dark = -1; self.wait = 12; self.home = false; };
  self.step = (dt, cam, aspect, second) => { // second: time in the flight, or -1 when walking
    self.light = self.eyes = 1;
    if (calm) return;
    const flying = second >= 0;
    if (flying && self.dark < 0 && second >= DARK && second < DARK + 0.5) self.dark = 0;
    if (!flying && self.dark < 0) {
      const close = self.crowd.map(m => hypot(m.x - cam[0], m.z - cam[2])), least = min(...close);
      if (least < 0.85 && cam[1] < 2.4) { self.dark = 0; self.home = true; } // touch one and they are gone
      else if (close.filter(d => d < 11).length > 1 && cam[1] < 4) { self.wait -= dt; if (self.wait < 0) { self.dark = 0; self.wait = 14 + 8 * hash(floor(cam[2] * 10), 1); } }
    }
    if (self.dark >= 0) {
      self.dark += dt; [self.light, self.eyes] = failing(self.dark);
      if (hidden(self.dark) && self.home) { goHome(); self.home = false; }
      if (self.dark > OUT) self.dark = -1;
    }
    if (flying && second < 4) return;
    let path = null;
    if (flying && second < 26) { path = []; for (let t = second; t < min(26, second + 9); t += 0.25) path.push([along(t, 1), along(t, 3)]); }
    creep(self.crowd, cam, aspect, dt, hidden(self.dark) && !self.home, flying ? (hidden(self.dark) ? 1.3 : 2.1) : 1.7, path, flying && second < 27.6 ? 50 : 1e9);
  };
  self.write = view => { view[11] = self.light; view[12] = self.eyes; self.crowd.forEach((m, i) => view.set([m.x, m.z, m.yaw, m.reach, m.lean], 16 + i * 5)); };
  return self;
}

// ------------------------------------------------------------------ worker threads trace the rays
const FRAME = 0, ROW = 1, DONE = 2, WIDTH = 3, HEIGHT = 4, SLOT = 5;
function work({ ctrl, view, color, depth, crew }) {
  let seen = 0;
  for (;;) {
    Atomics.wait(ctrl, FRAME, seen);
    seen = Atomics.load(ctrl, FRAME);
    if (seen < 0) return;
    const w = ctrl[WIDTH], h = ctrl[HEIGHT], slot = ctrl[SLOT];
    setup(view);
    for (let b; (b = Atomics.add(ctrl, ROW, 1)) * TILE < h;) renderBand(view, w, h, b, color[slot], depth[slot]);
    if (Atomics.add(ctrl, DONE, 1) === crew - 1) parentPort.postMessage(slot);
  }
}

// ------------------------------------------------------------------ turning pixels into characters
const RAMP = ' .\'`,:;~-+=*ox%#&@$';
// Every cell covers four pixels, two by two. A cell has only two colours, so pick the split that fits best.
const QUADS = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█'].map(c => c.charCodeAt(0));
const alike = (a, b, t) => abs((a >> 16) - (b >> 16)) <= t && abs(((a >> 8) & 255) - ((b >> 8) & 255)) <= t && abs((a & 255) - (b & 255)) <= t;
const P = new Int32Array(12), off = new Int32Array(4);
function compose(cols, rows, w, h, color, depth, letters, last, force) {
  const out = []; let fgNow = -1, bgNow = -1, cx = -1, cy = -1;
  const sx = w / (cols * 2), sy = h / (rows * 2);
  for (let y = 0; y < rows; y++) {
    const ra = min(h - 1, (y * 2 * sy) | 0) * w, rb = min(h - 1, ((y * 2 + 1) * sy) | 0) * w;
    for (let x = 0; x < cols; x++) {
      const pa = min(w - 1, (x * 2 * sx) | 0), pb = min(w - 1, ((x * 2 + 1) * sx) | 0), o = (y * cols + x) * 3;
      off[0] = ra + pa; off[1] = ra + pb; off[2] = rb + pa; off[3] = rb + pb;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 4; i++) { const q = off[i] * 3; r += P[i * 3] = color[q]; g += P[i * 3 + 1] = color[q + 1]; b += P[i * 3 + 2] = color[q + 2]; }
      let fg, back, code;
      if (letters) {
        r /= 4; g /= 4; b /= 4;
        const top = max(r, g, b), lum = (r * 3 + g * 5 + b * 2) / 2550, da = depth[off[0]], left = depth[ra + max(0, pa - 2)], up = depth[max(0, ra - w * 2) + pa];
        code = RAMP.charCodeAt(min(RAMP.length - 1, (lum ** 0.8 * RAMP.length) | 0));
        if (lum > 0.07 && da < 60) { if (abs(left - da) > 0.9 + da * 0.05) code = 124; else if (abs(up - da) > 0.9 + da * 0.05) code = 95; }
        const k = top ? min(255, top * 1.35 + 26) / top : 0;
        fg = (min(255, r * k) << 16) | (min(255, g * k) << 8) | min(255, b * k); back = ((r * 0.42) << 16) | ((g * 0.42) << 8) | (b * 0.42);
      } else {
        let best = -1, mask = 3;
        for (let m = 1; m < 8; m++) { // the further apart the two averages, the better the split
          let n = 0, ar = 0, ag = 0, ab = 0;
          for (let i = 0; i < 4; i++) if (m >> i & 1) { n++; ar += P[i * 3]; ag += P[i * 3 + 1]; ab += P[i * 3 + 2]; }
          const k = 4 - n, dr = ar / n - (r - ar) / k, dg = ag / n - (g - ag) / k, db = ab / n - (b - ab) / k, v = (dr * dr * 3 + dg * dg * 5 + db * db * 2) * n * k + (m === 3 ? 60 : 0);
          if (v > best) { best = v; mask = m; }
        }
        let n = 0, ar = 0, ag = 0, ab = 0;
        for (let i = 0; i < 4; i++) if (mask >> i & 1) { n++; ar += P[i * 3]; ag += P[i * 3 + 1]; ab += P[i * 3 + 2]; }
        const k = 4 - n;
        fg = ((ar / n) << 16) | ((ag / n) << 8) | (ab / n); back = (((r - ar) / k) << 16) | (((g - ag) / k) << 8) | ((b - ab) / k); code = QUADS[mask];
      }
      // Send only what the eye can see: dark colours need exact steps, bright ones do not.
      const t = r + g + b > (letters ? 90 : 360) ? 3 : 1;
      if (!letters && alike(fg, back, t + 1)) { code = 32; fg = back = ((r / 4) << 16) | ((g / 4) << 8) | (b / 4); }
      if (!force && last[o + 2] === code && alike(last[o + 1], back, t) && (code === 32 || alike(last[o], fg, t))) continue;
      if (alike(bgNow, back, t - 1) && bgNow >= 0) back = bgNow;
      if (code === 32) fg = fgNow; else if (alike(fgNow, fg, t - 1) && fgNow >= 0) fg = fgNow;
      last[o] = fg; last[o + 1] = back; last[o + 2] = code;
      if (cx !== x || cy !== y) out.push(`\x1b[${y + 1};${x + 1}H`);
      if (back !== bgNow && fg !== fgNow) out.push(`\x1b[38;2;${fg >> 16};${(fg >> 8) & 255};${fg & 255};48;2;${back >> 16};${(back >> 8) & 255};${back & 255}m`);
      else if (back !== bgNow) out.push(`\x1b[48;2;${back >> 16};${(back >> 8) & 255};${back & 255}m`);
      else if (fg !== fgNow) out.push(`\x1b[38;2;${fg >> 16};${(fg >> 8) & 255};${fg & 255}m`);
      bgNow = back; fgNow = fg;
      out.push(String.fromCharCode(code)); cx = x + 1; cy = y;
    }
  }
  return out.join('');
}

// Dust in the air, drawn over the finished picture. Each speck hangs in the world, so it drifts past as you move.
const MOTES = Array.from({ length: 80 }, (_, i) => [hash(i, 1) * 9 - 4.5, hash(i, 2) * 11 + 0.4, hash(i, 3) * 26, hash(i, 4)]);
function dust(view, w, h, color, depth) {
  const cy = cos(view[3]), sy = sin(view[3]), cp = cos(view[4]), sp = sin(view[4]), cr = cos(view[5]), sr = sin(view[5]), lens = 0.66;
  for (const m of MOTES) {
    const wy = (m[1] + view[6] * (0.12 + m[3] * 0.22)) % 11.5, px = m[0] + sin(view[6] * 0.5 + m[3] * 20) * 0.5 - view[0], py = wy + 0.2 - view[1];
    const pz = ((((m[2] - view[2]) % 26) + 26) % 26);
    const x = px * cy - pz * sy, zz = px * sy + pz * cy, z = zz * cp + py * sp, y = py * cp - zz * sp;
    if (z < 0.6) continue;
    const u0 = x / z, v0 = y / z, u = u0 * cr + v0 * sr, v = v0 * cr - u0 * sr;
    const ix = ((u / lens / view[9] + 1) * w / 2) | 0, iy = ((1 - v / lens) * h / 2) | 0;
    if (ix < 0 || iy < 0 || ix >= w || iy >= h || depth[iy * w + ix] < z) continue;
    const o = (iy * w + ix) * 3, s = (0.35 + 0.65 * abs(sin(view[6] * 2 + m[3] * 30))) * clamp(1.5 - z / 16, 0, 1) * 95 * view[11], f = HOURS[view[7] | 0].fire;
    color[o] = min(255, color[o] + f[0] * s * 0.5); color[o + 1] = min(255, color[o + 1] + f[1] * s * 0.62); color[o + 2] = min(255, color[o + 2] + f[2] * s * 0.9);
  }
}

// ------------------------------------------------------------------ the program
const HELP = `cathedral: a gothic cathedral in your terminal

  node cathedral.js [options]

  --text      draw with letters instead of blocks
  --hour N    1 midnight, 2 blood moon, 3 golden dawn
  --calm      the figures stay where they are
  --help      show this help

Keys
  W A S D     walk             Arrows   look around
  R F         rise, sink       Space    back to the flight
  T           letters/blocks   C        change the hour
  Q or Esc    quit
`;

function main() {
  const args = process.argv.slice(2), bad = args.find((a, i) => !['--text', '--hour', '--calm', '--help', '-h'].includes(a) && args[i - 1] !== '--hour');
  if (args.includes('--help') || args.includes('-h')) return void process.stdout.write(HELP);
  if (bad) { process.stderr.write(`Unknown option: ${bad}\n\n${HELP}`); process.exitCode = 1; return; }
  const asked = args.includes('--hour') ? Number(args[args.indexOf('--hour') + 1]) : 1;
  if (![1, 2, 3].includes(asked)) { process.stderr.write('--hour takes 1, 2 or 3\n'); process.exitCode = 1; return; }
  if (!process.stdout.isTTY) { process.stderr.write('Run this in a terminal window.\n'); process.exitCode = 1; return; }

  const MOST = 1000 * 600, crew = clamp((os.cpus().length || 2) - 1, 1, 14);
  const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));
  const ctrl = shared(Int32Array, 8), view = shared(Float64Array, VIEW);
  const color = [shared(Uint8Array, MOST * 3), shared(Uint8Array, MOST * 3)], depth = [shared(Float32Array, MOST), shared(Float32Array, MOST)];
  const views = [new Float64Array(VIEW), new Float64Array(VIEW)], sizes = [[0, 0], [0, 0]];

  let letters = args.includes('--text'), now = 0, then = process.hrtime.bigint(), tour = true, s = 0, hourNow = asked - 1, closed = false;
  let cols = 0, rows = 0, last = null, force = true, detail = 1, slow = 0, quick = 0, rays = 1, writing = false, waiting = -1, hint = 7;
  const me = { p: [0, 1.1, 0], yaw: 0, pitch: 0, roll: 0, v: [0, 0, 0], turn: [0, 0] }, held = {};
  let blend = 1, from = null; const story = makeStory(args.includes('--calm'));

  function size() { cols = max(20, process.stdout.columns || 80); rows = max(8, process.stdout.rows || 24); last = new Int32Array(cols * rows * 3).fill(-1); force = true; detail = 1; rays = 1; slow = quick = 0; hint = max(hint, cols < 300 ? 5 : 0); }

  function steer(dt) {
    const on = k => (held[k] > now ? 1 : 0);
    if (tour) {
      s += dt / TOUR;
      if (s >= 1) { s = 0; hourNow = (hourNow + 1) % HOURS.length; story.reset(); }
      const f = flight(s);
      if (blend < 1) { // glide back from wherever the visitor was standing
        blend = min(1, blend + dt / 2.5); const q = blend * blend * (3 - 2 * blend);
        for (let i = 0; i < 6; i++) f[i] = from[i] + (f[i] - from[i]) * q;
      }
      me.p = [f[0], f[1], f[2]]; me.yaw = f[3]; me.pitch = f[4]; me.roll = f[5];
      return blend < 1 ? 0 : whiteness(s);
    }
    const soft = 1 - exp(-dt * 7), fwd = on('w') - on('s'), str = on('d') - on('a'), cy = cos(me.yaw), sy = sin(me.yaw);
    const want = [(sy * fwd + cy * str) * 5.5, (on('r') - on('f')) * 4, (cy * fwd - sy * str) * 5.5];
    for (let i = 0; i < 3; i++) me.v[i] += (want[i] - me.v[i]) * soft;
    me.turn[0] += ((on('right') - on('left')) * 1.5 - me.turn[0]) * soft; me.turn[1] += ((on('up') - on('down')) * 0.9 - me.turn[1]) * soft;
    me.yaw += me.turn[0] * dt; me.pitch = clamp(me.pitch + me.turn[1] * dt, -1.1, 1.2); me.roll += (me.turn[0] * -0.05 - me.roll) * soft;
    for (const i of [0, 2, 1]) { // slide along walls, never through them
      const p = me.p.slice(); p[i] += me.v[i] * dt;
      if (map(p[0], p[1], p[2]) > 0.45 || map(p[0], p[1], p[2]) > map(me.p[0], me.p[1], me.p[2])) me.p = p; else me.v[i] = 0;
    }
    return 0;
  }

  let slot = 0, started = 0;
  function launch() {
    const t = process.hrtime.bigint(), dt = min(0.1, Number(t - then) / 1e9); then = t; now += dt; hint -= dt;
    const white = steer(dt), aspect = cols / (rows * 2);
    story.step(dt, [...me.p, me.yaw, me.pitch], aspect, tour && blend === 1 ? s * TOUR : -1);
    slot ^= 1;
    const limit = sqrt(MOST / (cols * rows * 4)), q = min(limit, 1 / detail), w = max(16, floor(cols * 2 * q)), h = max(16, floor(rows * 2 * q));
    view.set([me.p[0], me.p[1], me.p[2], me.yaw, me.pitch, me.roll, now, hourNow, white, aspect, rays]); story.write(view);
    views[slot].set(view); sizes[slot] = [w, h];
    ctrl[WIDTH] = w; ctrl[HEIGHT] = h; ctrl[SLOT] = slot; ctrl[ROW] = 0; ctrl[DONE] = 0; started = performance.now();
    Atomics.add(ctrl, FRAME, 1); Atomics.notify(ctrl, FRAME);
  }

  // Show one picture while the workers are already tracing the next one.
  function show(done) {
    if (closed) return;
    const cost = performance.now() - started;
    if (writing) { waiting = done; return; } // the terminal is still busy with the last one
    // Trade sharpness for smoothness when the window is too big for this computer.
    if (cost > 46) { if (++slow > 8) { if (rays > 1) rays /= 2; else detail = min(4, detail * 1.2); slow = 0; } } else slow = 0;
    if (cost < 16) { if (++quick > 50) { if (detail > 1) detail = max(1, detail / 1.2); else if (rays < 4) rays *= 2; quick = 0; } } else quick = 0;
    launch();
    const [w, h] = sizes[done];
    dust(views[done], w, h, color[done], depth[done]);
    let out = compose(cols, rows, w, h, color[done], depth[done], letters, last, force);
    force = false;
    if (hint > 0) {
      const keys = ' W A S D walk   arrows look   space fly   T letters   C hour   Q quit ', sharper = cols < 300 ? '  Ctrl and minus: sharper picture ' : '';
      const text = keys.length + sharper.length < cols ? keys + sharper : keys;
      if (text.length < cols) out += `\x1b[${rows};${((cols - text.length) >> 1) + 1}H\x1b[48;2;10;8;14m\x1b[38;2;214;190;150m${text}`;
    } else if (hint > -1) { hint = -2; force = true; }
    writing = true;
    process.stdout.write(`\x1b[?2026h${out}\x1b[0m\x1b[?2026l`, () => { writing = false; if (waiting >= 0) { const n = waiting; waiting = -1; show(n); } });
  }

  function quit(code) {
    if (closed) return; closed = true;
    Atomics.store(ctrl, FRAME, -1); Atomics.notify(ctrl, FRAME);
    process.stdout.write('\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l', () => process.exit(code));
  }

  const ARROWS = { A: 'up', B: 'down', C: 'right', D: 'left' };
  function key(k) {
    if (k === 'q' || k === '\x1b' || k === '\x03') return quit(0);
    if (k === ' ') { if (!tour) { s = nearest(me.p[2]); const turn = flight(s)[3]; from = [...me.p, turn + atan2(sin(me.yaw - turn), cos(me.yaw - turn)), me.pitch, me.roll]; tour = true; blend = 0; } return; }
    if (k === 't') { letters = !letters; force = true; return; }
    if (k === 'c') { hourNow = (hourNow + 1) % HOURS.length; return; }
    if ('wasdrf'.includes(k) || k.length > 1) {
      if (tour) { tour = false; me.v = [0, 0, 0]; me.turn = [0, 0]; }
      held[k] = now + (held[k] > now - 0.2 ? 0.16 : 0.42); // terminals report no key release, so a press lasts a moment
    }
  }
  function nearest(z) { let best = 0, d = 1e9; for (let i = 0; i < 200; i++) { const q = abs(flight(i / 200)[2] - z); if (q < d - 0.01) { d = q; best = i / 200; } } return min(best, 0.9); }

  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => {
    // Cyrillic keys sit in the same places as the Latin ones.
    const same = { 'ц': 'w', 'ф': 'a', 'ы': 's', 'в': 'd', 'к': 'r', 'а': 'f', 'е': 't', 'с': 'c', 'й': 'q' };
    for (const m of d.match(/\x1b[[O][ABCD]|\x1b|[^\x1b]/g) || []) { if (m.length > 2) key(ARROWS[m[2]]); else { const k = m.toLowerCase(); key(same[k] || k); } }
  });
  process.stdout.on('resize', size); process.stdout.on('error', () => process.exit(0));
  for (const e of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) try { process.on(e, () => quit(0)); } catch { /* not on this system */ }
  process.on('uncaughtException', e => { closed = true; process.stdout.write('\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l'); console.error(e); process.exit(1); });

  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J');
  size();
  for (let i = 0; i < crew; i++) {
    const w = new Worker(__filename, { workerData: { ctrl, view, color, depth, crew } });
    w.on('message', show); w.on('error', e => { throw e; });
  }
  launch();
}

if (!isMainThread && workerData && workerData.ctrl) work(workerData);
else if (require.main === module) main();
else module.exports = { map, setup, renderBand, compose, dust, flight, whiteness, makeStory, HOURS, TOUR, BAY, VIEW, TILE };
