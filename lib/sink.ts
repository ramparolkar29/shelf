/**
 * Pure maths for the sinking 404 page, kept free of the canvas so it can be
 * unit-tested in node like lib/three/cards.ts.
 */

export function clamp(value: number, max: number): number {
  return Math.max(-max, Math.min(max, value));
}

export function clampRange(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export type WindowShakeImpulse = {
  tiltKick: number;
  pushX: number;
  pushY: number;
  splashX: number;
  splashStrength: number;
};

/**
 * Reaction to the browser window itself being shaken (screenX/Y velocity
 * acceleration): a slosh tilt kick, a push on every free body and an
 * optional splash on the side the window surged toward.
 */
export function windowShakeImpulse(wax: number, way: number): WindowShakeImpulse {
  if (Math.abs(wax) <= 45 && Math.abs(way) <= 55) {
    return { tiltKick: 0, pushX: 0, pushY: 0, splashX: 0, splashStrength: 0 };
  }
  return {
    tiltKick: clamp(-wax * 0.55, 900),
    pushX: clamp(-wax * 0.14, 360),
    pushY: clamp(-way * 0.1, 240),
    splashX: wax > 0 ? 0.2 : 0.8,
    splashStrength: Math.abs(wax) > 220 ? Math.min(480, Math.abs(wax) * 0.55) : 0,
  };
}

/** Height offset of wave column i from a tilt pivoting at the tank centre. */
export function tiltOffset(i: number, cols: number, tilt: number): number {
  return ((i / (cols - 1)) - 0.5) * tilt;
}

/** Water surface height in px at x, lerped between columns, tilt applied. */
export function waterSurfaceAt(
  x: number,
  columns: ArrayLike<number>,
  width: number,
  tilt: number,
): number {
  const cols = columns.length;
  if (cols < 2) return columns[0] ?? 0;
  const t = Math.max(0, Math.min(cols - 1, (x / Math.max(1, width)) * (cols - 1)));
  const i = Math.min(Math.floor(t), cols - 2);
  const f = t - i;
  const y0 = columns[i] + tiltOffset(i, cols, tilt);
  const y1 = columns[i + 1] + tiltOffset(i + 1, cols, tilt);
  return y0 * (1 - f) + y1 * f;
}

/** One spring step for a wave column: pull to target, damp velocity, integrate. */
export function waveSpringStep(
  y: number,
  v: number,
  dt: number,
  target: number,
  stiffness: number,
  damping: number,
): { y: number; v: number } {
  const nv = (v + (target - y) * stiffness * dt) * Math.pow(damping, dt * 1.6);
  return { y: y + nv * dt, v: nv };
}

/** Traveling-wave passes: move height differences to neighbouring columns. */
export function propagateWaves(
  waterY: Float32Array,
  waterV: Float32Array,
  dt: number,
  spread = 0.24,
  passes = 4,
  k = 18,
): void {
  const cols = waterY.length;
  const leftD = new Float32Array(cols);
  const rightD = new Float32Array(cols);
  for (let pass = 0; pass < passes; pass += 1) {
    for (let i = 0; i < cols; i += 1) {
      if (i > 0) {
        leftD[i] = spread * (waterY[i] - waterY[i - 1]);
        waterV[i - 1] += leftD[i] * k * dt;
      }
      if (i < cols - 1) {
        rightD[i] = spread * (waterY[i] - waterY[i + 1]);
        waterV[i + 1] += rightD[i] * k * dt;
      }
    }
    for (let i = 0; i < cols; i += 1) {
      if (i > 0) waterY[i - 1] += leftD[i];
      if (i < cols - 1) waterY[i + 1] += rightD[i];
    }
  }
}

/** Splash velocity added to the columns around x with a cosine falloff. */
export function splashImpulse(
  waterV: Float32Array,
  x: number,
  width: number,
  strength: number,
  spread = 4,
): void {
  const cols = waterV.length;
  const center = Math.round((x / Math.max(1, width)) * (cols - 1));
  for (let i = -spread; i <= spread; i += 1) {
    const idx = center + i;
    if (idx < 0 || idx >= cols) continue;
    const falloff = Math.cos((i / (spread + 1)) * (Math.PI * 0.5));
    waterV[idx] += strength * falloff * falloff;
  }
}

/** Net vertical velocity delta for a body this frame. Positive is downward. */
export function bodyBuoyancyDelta(
  gravity: number,
  density: number,
  scale: number,
  submerged: number,
  dt: number,
): number {
  return gravity * dt * (1 - (scale * submerged) / density);
}

/** Is a screen point inside a rotated body's (slightly enlarged) box? */
export function hitTestRotated(
  bx: number,
  by: number,
  angle: number,
  w: number,
  h: number,
  px: number,
  py: number,
  slack = 0.56,
): boolean {
  const dx = px - bx;
  const dy = py - by;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) <= w * slack && Math.abs(ly) <= h * slack;
}

export type DragSample = { x: number; y: number; t: number };
export type Fling = { vx: number; vy: number; spin: number };

/** Release velocity from the last drag samples, in px/s, plus throw spin. */
export function flingVelocity(history: DragSample[], maxSpeed = 1350): Fling {
  if (history.length < 2) return { vx: 0, vy: 0, spin: 0 };
  const first = history[0];
  const last = history[history.length - 1];
  const dt = Math.max(0.016, (last.t - first.t) / 1000);
  const vx = clamp((last.x - first.x) / dt, maxSpeed);
  const vy = clamp((last.y - first.y) / dt, maxSpeed);
  return { vx, vy, spin: clamp(vx * 0.0045, 9) };
}
