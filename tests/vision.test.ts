import { describe, expect, it } from "vitest";
import { calibrate, checkFingers, corners, fretX, locate, locateTips, pressPoint } from "../src/lib/vision/fretboard";
import { project, solveHomography, type H } from "../src/lib/vision/homography";
import { BoardTracker, isConvex, plausible, type Gray } from "../src/lib/vision/track";

// Una cámara cualquiera, en ángulo.
const camera: H = [1.9, 0.35, 180, -0.4, 2.1, 330, -0.0004, 0.0006, 1];
const cal = calibrate(corners(12).map((p) => project(camera, p)), 12)!;
const tips = (list: [finger: number, string: number, fret: number][]) =>
  Object.fromEntries(list.map(([f, s, t]) => [f, project(cal.toBoard, project(camera, pressPoint(s, t)))]));

describe("diapasón", () => {
  it("recupera cuerda y traste vistos en ángulo", () => {
    for (let s = 1; s <= 6; s++) for (let f = 1; f <= 12; f++) {
      const l = locate(project(cal.toBoard, project(camera, pressPoint(s, f))));
      expect(l.fret).toBe(f);
      expect(l.string).toBeCloseTo(s, 3);
    }
  });
  it("el traste 12 está a la mitad del tiro", () => expect(fretX(12)).toBeCloseTo(325));
  it("cuatro puntos alineados no calibran", () => {
    const line = [0, 1, 2, 3].map((i) => ({ x: i * 10, y: i * 5 }));
    expect(solveHomography(line, corners(12))).toBeNull();
  });
});

describe("dedos", () => {
  it("La menor bien puesto", () => expect(checkFingers("Am", tips([[1, 2, 1], [2, 4, 2], [3, 3, 2]])).every((c) => c.ok)).toBe(true));
  it("avisa hacia dónde mover", () => {
    const r = checkFingers("Am", tips([[1, 2, 1], [2, 6, 2], [3, 3, 4]]));
    expect(r.find((c) => c.finger === 1)!.ok).toBe(true);
    expect(r.find((c) => c.finger === 2)!.hint).toContain("agudas");
    expect(r.find((c) => c.finger === 3)!.hint).toContain("cejuela");
  });
  it("un dedo que no se ve no es un error", () => {
    const r = checkFingers("Am", tips([[1, 2, 1]])).find((c) => c.finger === 3)!;
    expect(r).toMatchObject({ ok: false, hint: null });
  });
  it("de la cejilla se controla solo la punta del índice", () => expect(checkFingers("F", {}).map((c) => c.finger).sort()).toEqual([1, 2, 3, 4]));
});

describe("seguimiento del diapasón", () => {
  // Diapasón dibujado: fondo oscuro con cuerdas y trastes, visto a través de un corrimiento y un giro.
  const frame = (dx: number, dy: number, rot: number, hand = false): Gray => {
    const w = 640, h = 360, d = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x - 320 - dx) * Math.cos(rot) + (y - 180 - dy) * Math.sin(rot) + 200;
      const v = -(x - 320 - dx) * Math.sin(rot) + (y - 180 - dy) * Math.cos(rot) + 40;
      let g = 120 + 20 * Math.sin(x / 37) + 15 * Math.cos(y / 23);
      if (u > 0 && u < 400 && v > 0 && v < 80) {
        g = 45;
        for (let f = 0; f <= 12; f++) g += 130 * Math.exp(-(((u - fretX(f) * 1.23) / 1.6) ** 2));
        for (let s = 0; s < 6; s++) g += 100 * Math.exp(-(((v - 5 - s * 14) / 1.2) ** 2));
      }
      if (hand && Math.hypot(x - 420, y - 200) < 45) g = 200;
      d[y * w + x] = g;
    }
    return { w, h, d };
  };
  const quad = (dx: number, dy: number, rot: number) =>
    [[0, 5], [0, 75], [400, 75], [400, 5]].map(([u, v]) => ({
      x: 320 + dx + (u - 200) * Math.cos(rot) - (v - 40) * Math.sin(rot),
      y: 180 + dy + (u - 200) * Math.sin(rot) + (v - 40) * Math.cos(rot),
    }));

  it("sigue un movimiento de 40 px y 5 grados con la mano tapando parte", () => {
    const t = new BoardTracker(frame(0, 0, 0), quad(0, 0, 0));
    for (let i = 1; i <= 12; i++) expect(t.update(frame(i * 3.3, i * 1.5, i * 0.0073, i > 3))).not.toBeNull();
    quad(12 * 3.3, 18, 12 * 0.0073).forEach((p, i) => expect(Math.hypot(p.x - t.quad[i].x, p.y - t.quad[i].y)).toBeLessThan(4));
  });
  it("avisa si el diapasón desaparece", () => {
    const t = new BoardTracker(frame(0, 0, 0), quad(0, 0, 0));
    expect(t.update({ w: 640, h: 360, d: new Float32Array(640 * 360).fill(90) })).toBeNull();
  });
  it("devuelve null cuando el recuadro sale por completo de la imagen", () => {
    // Solo los primeros trastes: el resto del mástil sigue a la vista y daría una posición falsa.
    const nut = quad(0, 0, 0).map((p, i) => (i < 2 ? p : { x: 290, y: p.y }));
    const t = new BoardTracker(frame(0, 0, 0), nut);
    let i = 0;
    while (i < 40 && t.update(frame(-10 * ++i, 0, 0)));
    expect(i).toBeLessThan(40);
    // Llegó siguiendo bien hasta el borde y se quedó con la última posición creíble.
    const edge = Math.max(...t.quad.map((p) => p.x));
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(edge).toBeLessThan(12);
  });
});

describe("recuadro posible", () => {
  const q = [{ x: 100, y: 100 }, { x: 100, y: 140 }, { x: 300, y: 150 }, { x: 300, y: 90 }];
  const ok = (after: typeof q) => plausible(q, after, 640, 360);
  const scale = (kx: number, ky: number) => q.map((p) => ({ x: 200 + (p.x - 200) * kx, y: 120 + (p.y - 120) * ky }));

  it("acepta un movimiento normal", () => {
    expect(ok(q.map((p) => ({ x: p.x + 20, y: p.y - 10 })))).toBe(true);
    expect(ok(scale(1.1, 1.1))).toBe(true);
  });
  it("acepta que salga una parte", () => expect(ok(q.map((p) => ({ x: p.x - 200, y: p.y })))).toBe(true));
  it("rechaza saltos de tamaño, aplastamientos y vueltas", () => {
    expect(ok(scale(1.5, 1.5))).toBe(false);
    expect(ok(scale(0.7, 0.7))).toBe(false);
    expect(ok(scale(2, 0.5))).toBe(false);
    expect(ok(scale(-1, 1))).toBe(false);
  });
  it("rechaza lados cruzados y esquinas fuera", () => {
    expect(isConvex([q[0], q[2], q[1], q[3]])).toBe(false);
    expect(ok([q[1], q[0], q[2], q[3]])).toBe(false);
    expect(ok(q.map((p) => ({ x: p.x - 400, y: p.y })))).toBe(false);
  });
});

describe("yemas para registrar", () => {
  it("da traste y cuerda, y omite las que están lejos del diapasón", () => {
    const r = locateTips({ ...tips([[1, 2, 1], [3, 3, 2]]), 2: { x: 60, y: 90 }, 4: { x: 700, y: 0 } });
    expect(Object.keys(r)).toEqual(["1", "3"]);
    expect(r[1]!.fret).toBe(1);
    expect(r[1]!.string).toBeCloseTo(2, 3);
  });
});
