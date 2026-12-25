import type { Point } from "./homography";

/** Imagen en grises, un valor por píxel. */
export type Gray = { w: number; h: number; d: Float32Array };
type Affine = [a: number, b: number, tx: number, c: number, d: number, ty: number];

const HALF = 7;
const LEVELS = 4;

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Gray {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11;
  return { w, h, d };
}

function shrink(g: Gray): Gray {
  const w = g.w >> 1;
  const h = g.h >> 1;
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * g.w + 2 * x;
    d[y * w + x] = (g.d[i] + g.d[i + 1] + g.d[i + g.w] + g.d[i + g.w + 1]) / 4;
  }
  return { w, h, d };
}

const pyramid = (g: Gray) => { const p = [g]; while (p.length < LEVELS) p.push(shrink(p.at(-1)!)); return p; };

function sample(g: Gray, x: number, y: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * g.w + x0;
  return (g.d[i] * (1 - fx) + g.d[i + 1] * fx) * (1 - fy) + (g.d[i + g.w] * (1 - fx) + g.d[i + g.w + 1] * fx) * fy;
}
const inside = (g: Gray, x: number, y: number, m: number) => x >= m && y >= m && x < g.w - m - 1 && y < g.h - m - 1;

/** Mueve un punto de una imagen a la siguiente (Lucas-Kanade piramidal). */
function follow(a: Gray[], b: Gray[], p: Point): Point | null {
  let dx = 0;
  let dy = 0;
  for (let l = LEVELS - 1; l >= 0; l--) {
    const s = 2 ** l;
    const px = p.x / s;
    const py = p.y / s;
    if (!inside(a[l], px, py, HALF + 1)) return null;
    let gxx = 0, gxy = 0, gyy = 0;
    const win: [ox: number, oy: number, v: number, gx: number, gy: number][] = [];
    for (let oy = -HALF; oy <= HALF; oy++) for (let ox = -HALF; ox <= HALF; ox++) {
      const x = px + ox;
      const y = py + oy;
      const gx = (sample(a[l], x + 1, y) - sample(a[l], x - 1, y)) / 2;
      const gy = (sample(a[l], x, y + 1) - sample(a[l], x, y - 1)) / 2;
      gxx += gx * gx; gxy += gx * gy; gyy += gy * gy;
      win.push([ox, oy, sample(a[l], x, y), gx, gy]);
    }
    const det = gxx * gyy - gxy * gxy;
    if (det < 1e-3) return null;
    for (let it = 0; it < 8; it++) {
      const qx = px + dx / s;
      const qy = py + dy / s;
      if (!inside(b[l], qx, qy, HALF + 1)) return null;
      let ex = 0, ey = 0;
      for (const [ox, oy, v, gx, gy] of win) {
        const e = v - sample(b[l], qx + ox, qy + oy);
        ex += e * gx; ey += e * gy;
      }
      const ux = (gyy * ex - gxy * ey) / det;
      const uy = (gxx * ey - gxy * ex) / det;
      dx += ux * s; dy += uy * s;
      if (Math.hypot(ux, uy) < 0.02) break;
    }
  }
  return { x: p.x + dx, y: p.y + dy };
}

/** Giro, escala y traslación: con pocos puntos es más estable que un ajuste afín, que aplasta el recuadro. */
function fitSimilarity(from: Point[], to: Point[]): Affine | null {
  const n = from.length;
  const c = (v: Point[]) => v.reduce((a, p) => ({ x: a.x + p.x / n, y: a.y + p.y / n }), { x: 0, y: 0 });
  const m = c(from), u = c(to);
  let dot = 0, cross = 0, size = 0;
  from.forEach((p, i) => {
    const x = p.x - m.x, y = p.y - m.y, X = to[i].x - u.x, Y = to[i].y - u.y;
    dot += x * X + y * Y; cross += x * Y - y * X; size += x * x + y * y;
  });
  if (size < 1) return null;
  const a = dot / size, b = cross / size;
  return [a, -b, u.x - a * m.x + b * m.y, b, a, u.y - b * m.x - a * m.y];
}

/** El recuadro estirado a lo largo del mástil, para seguirlo aunque la mano tape los primeros trastes. */
const stretch = ([a, b, c, d]: Point[], back = 0.25, ahead = 0.8): Point[] => {
  const go = (p: Point, q: Point, k: number) => ({ x: p.x + (p.x - q.x) * k, y: p.y + (p.y - q.y) * k });
  return [go(a, d, back), go(b, c, back), go(c, b, ahead), go(d, a, ahead)];
};

function fitAffine(from: Point[], to: Point[]): Affine | null {
  const n = from.length;
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / n;
  const mx = mean(from.map((p) => p.x)), my = mean(from.map((p) => p.y));
  const ux = mean(to.map((p) => p.x)), uy = mean(to.map((p) => p.y));
  let xx = 0, xy = 0, yy = 0, xu = 0, yu = 0, xv = 0, yv = 0;
  from.forEach((p, i) => {
    const x = p.x - mx, y = p.y - my, u = to[i].x - ux, v = to[i].y - uy;
    xx += x * x; xy += x * y; yy += y * y; xu += x * u; yu += y * u; xv += x * v; yv += y * v;
  });
  const det = xx * yy - xy * xy;
  if (det < 1) return null;
  const a = (xu * yy - yu * xy) / det, b = (yu * xx - xu * xy) / det;
  const c = (xv * yy - yv * xy) / det, d = (yv * xx - xv * xy) / det;
  return [a, b, ux - a * mx - b * my, c, d, uy - c * mx - d * my];
}
const apply = (m: Affine, p: Point): Point => ({ x: m[0] * p.x + m[1] * p.y + m[2], y: m[3] * p.x + m[4] * p.y + m[5] });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function inQuad(q: Point[], p: Point) {
  const sides = q.map((a, i) => { const b = q[(i + 1) % 4]; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); });
  return sides.every((s) => s > 0) || sides.every((s) => s < 0);
}

/** Esquinas marcadas dentro del diapasón (cruces de cuerdas y trastes), separadas entre sí. */
function features(g: Gray, quad: Point[], max = 60): Point[] {
  const found: { p: Point; s: number }[] = [];
  const xs = quad.map((p) => p.x), ys = quad.map((p) => p.y);
  for (let y = Math.max(12, Math.min(...ys)) | 0; y < Math.min(g.h - 12, Math.max(...ys)); y += 3)
    for (let x = Math.max(12, Math.min(...xs)) | 0; x < Math.min(g.w - 12, Math.max(...xs)); x += 3) {
      if (!inQuad(quad, { x, y })) continue;
      let xx = 0, xy = 0, yy = 0;
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
        const k = (y + j) * g.w + x + i;
        const gx = g.d[k + 1] - g.d[k - 1], gy = g.d[k + g.w] - g.d[k - g.w];
        xx += gx * gx; xy += gx * gy; yy += gy * gy;
      }
      found.push({ p: { x, y }, s: (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy) });
    }
  found.sort((a, b) => b.s - a.s);
  const out: Point[] = [];
  for (const f of found) {
    if (out.length >= max || f.s < found[0].s * 0.02 || f.s < 200) break;
    if (out.every((p) => dist(p, f.p) > 10)) out.push(f.p);
  }
  return out;
}

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
/** Verdadero si los cuatro puntos, en orden, dan la vuelta sin cruzarse ni hundirse. */
export function isConvex(q: Point[]) {
  const turns = q.map((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4]));
  return turns.every((t) => t > 0) || turns.every((t) => t < 0);
}
/** Área con signo: se invierte si el recuadro se da vuelta. */
const area = (q: Point[]) => q.reduce((sum, a, i) => { const b = q[(i + 1) % 4]; return sum + a.x * b.y - b.x * a.y; }, 0) / 2;

/** Si una guitarra real pudo pasar de un recuadro al otro entre dos cuadros seguidos. */
export function plausible(before: Point[], after: Point[], w: number, h: number) {
  const near = (ratio: number) => ratio > 0.6 && ratio < 1.6;
  const side = (q: Point[], i: number) => dist(q[i], q[(i + 1) % 4]);
  return isConvex(after)
    && near(area(after) / area(before))
    && before.every((_, i) => near(side(after, i) / side(before, i)))
    && after.some((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h);
}

/** Sigue el diapasón mientras la guitarra se mueve. Los puntos tapados por la mano se descartan solos. */
export class BoardTracker {
  private prev: Gray[];
  private pts: Point[];
  private seed = 1;

  constructor(first: Gray, public quad: Point[]) {
    this.prev = pyramid(first);
    this.pts = features(first, stretch(quad));
  }

  /** Esquinas en la imagen nueva, o null si se perdió el diapasón. */
  update(g: Gray): Point[] | null {
    const next = pyramid(g);
    const from: Point[] = [];
    const to: Point[] = [];
    for (const p of this.pts) {
      const q = follow(this.prev, next, p);
      // Ida y vuelta: si no regresa al mismo lugar, el punto se tapó o se confundió.
      const back = q && follow(next, this.prev, q);
      if (q && back && dist(back, p) < 0.8) { from.push(p); to.push(q); }
    }
    let keep: number[] = [];
    for (let t = 0; t < 60 && from.length >= 8; t++) {
      const pick = [0, 1].map(() => (this.seed = (this.seed * 48271) % 2147483647) % from.length);
      const m = fitSimilarity(pick.map((i) => from[i]), pick.map((i) => to[i]));
      if (!m) continue;
      const ok = from.flatMap((p, i) => (dist(apply(m, p), to[i]) < 2 ? [i] : []));
      if (ok.length > keep.length) keep = ok;
    }
    const m = keep.length >= 8 ? fitAffine(keep.map((i) => from[i]), keep.map((i) => to[i])) : null;
    if (!m) return null;
    const quad = this.quad.map((p) => apply(m, p));
    if (!plausible(this.quad, quad, g.w, g.h)) return null;
    this.quad = quad;
    this.pts = keep.map((i) => to[i]);
    if (this.pts.length < 30) {
      for (const f of features(g, stretch(this.quad))) if (this.pts.every((p) => dist(p, f) > 10)) this.pts.push(f);
    }
    this.prev = next;
    return this.quad;
  }
}
