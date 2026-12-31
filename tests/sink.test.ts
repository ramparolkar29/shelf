import { describe, expect, it } from "vitest";
import {
  bodyBuoyancyDelta,
  clamp,
  clampRange,
  flingVelocity,
  hitTestRotated,
  propagateWaves,
  splashImpulse,
  tiltOffset,
  waterSurfaceAt,
  waveSpringStep,
  windowShakeImpulse,
} from "@/lib/sink";

describe("windowShakeImpulse", () => {
  it("stays calm under the threshold", () => {
    const impulse = windowShakeImpulse(30, 40);
    expect(impulse.tiltKick).toBe(0);
    expect(impulse.pushX).toBe(0);
    expect(impulse.splashStrength).toBe(0);
  });

  it("kicks the tilt and splashes on the side the window surged toward", () => {
    const impulse = windowShakeImpulse(-600, 0);
    expect(impulse.tiltKick).toBeCloseTo(330);
    expect(impulse.pushX).toBeCloseTo(84);
    expect(impulse.splashX).toBeCloseTo(0.8);
    expect(impulse.splashStrength).toBeCloseTo(330);
  });

  it("clamps extreme surges", () => {
    const impulse = windowShakeImpulse(-4000, -900);
    expect(Math.abs(impulse.tiltKick)).toBeLessThanOrEqual(900);
    expect(Math.abs(impulse.pushX)).toBeLessThanOrEqual(360);
    expect(Math.abs(impulse.pushY)).toBeLessThanOrEqual(240);
    expect(impulse.splashStrength).toBeLessThanOrEqual(480);
  });
});

describe("tiltOffset and waterSurfaceAt", () => {
  it("has zero tilt offset at the centre column", () => {
    expect(tiltOffset(1, 3, 60)).toBeCloseTo(0);
  });

  it("lerps the surface between columns and applies tilt", () => {
    const columns = [100, 100, 100];
    expect(waterSurfaceAt(75, columns, 300, 0)).toBeCloseTo(100);
    expect(waterSurfaceAt(0, columns, 300, 60)).toBeCloseTo(70);
  });

  it("clamps queries outside the tank", () => {
    const columns = [100, 120];
    expect(waterSurfaceAt(-50, columns, 200, 0)).toBeCloseTo(100);
    expect(waterSurfaceAt(500, columns, 200, 0)).toBeCloseTo(120);
  });
});

describe("waveSpringStep", () => {
  it("pulls a displaced column back toward the target", () => {
    let state = waveSpringStep(140, 0, 0.016, 100, 128, 0.24);
    expect(state.v).toBeLessThan(0);
    let steps = 0;
    while (state.y > 100.5 && steps < 2000) {
      state = waveSpringStep(state.y, state.v, 0.016, 100, 128, 0.24);
      steps += 1;
    }
    expect(steps).toBeLessThan(2000);
    expect(state.y).toBeLessThanOrEqual(100.5);
  });

  it("damps velocity instead of ringing forever", () => {
    const state = waveSpringStep(100, 300, 0.016, 100, 128, 0.24);
    expect(Math.abs(state.v)).toBeLessThan(300);
  });
});

describe("propagateWaves", () => {
  it("spreads a hump into its neighbours", () => {
    const waterY = new Float32Array(9);
    const waterV = new Float32Array(9);
    waterY[4] = 40;
    propagateWaves(waterY, waterV, 0.016);
    expect(waterY[3]).toBeGreaterThan(0);
    expect(waterY[5]).toBeGreaterThan(0);
    expect(waterY[4]).toBeLessThan(40);
  });

  it("leaves a flat surface untouched", () => {
    const waterY = new Float32Array(9).fill(50);
    const waterV = new Float32Array(9);
    propagateWaves(waterY, waterV, 0.016);
    expect(Array.from(waterY)).toEqual(Array(9).fill(50));
  });
});

describe("splashImpulse", () => {
  it("peaks at the splash centre and respects the spread", () => {
    const waterV = new Float32Array(21);
    splashImpulse(waterV, 100, 200, 240);
    expect(waterV[10]).toBeCloseTo(240);
    expect(Math.abs(waterV[9])).toBeGreaterThan(0);
    expect(Math.abs(waterV[9])).toBeLessThan(240);
    expect(waterV[17]).toBe(0);
  });

  it("never writes outside the array", () => {
    const waterV = new Float32Array(5);
    splashImpulse(waterV, 0, 100, 300, 8);
    expect(waterV.length).toBe(5);
  });
});

describe("bodyBuoyancyDelta", () => {
  it("is plain gravity when dry", () => {
    expect(bodyBuoyancyDelta(820, 0.58, 1, 0, 0.016)).toBeCloseTo(820 * 0.016);
  });

  it("lifts a light body once fully submerged", () => {
    expect(bodyBuoyancyDelta(820, 0.58, 1, 1, 0.016)).toBeLessThan(0);
  });

  it("sinks a heavy body even when submerged", () => {
    expect(bodyBuoyancyDelta(820, 1.5, 1, 1, 0.016)).toBeGreaterThan(0);
  });
});

describe("hitTestRotated", () => {
  const w = 100;
  const h = 50;
  it("hits the centre and the box, misses outside", () => {
    expect(hitTestRotated(200, 200, 0, w, h, 200, 200)).toBe(true);
    expect(hitTestRotated(200, 200, 0, w, h, 240, 200)).toBe(true);
    expect(hitTestRotated(200, 200, 0, w, h, 260, 200)).toBe(false);
  });

  it("follows the rotation", () => {
    expect(hitTestRotated(200, 200, Math.PI / 4, w, h, 235, 235)).toBe(true);
    expect(hitTestRotated(200, 200, Math.PI / 4, w, h, 235, 165)).toBe(false);
  });
});

describe("flingVelocity", () => {
  it("needs at least two samples", () => {
    expect(flingVelocity([{ x: 0, y: 0, t: 0 }])).toEqual({ vx: 0, vy: 0, spin: 0 });
  });

  it("converts a quick swipe into px/s plus spin", () => {
    const fling = flingVelocity([
      { x: 0, y: 100, t: 0 },
      { x: 150, y: 100, t: 100 },
    ]);
    expect(fling.vx).toBeLessThanOrEqual(1350);
    expect(fling.vx).toBeGreaterThan(0);
    expect(fling.spin).toBeGreaterThan(0);
  });

  it("survives a zero-duration history without dividing by zero", () => {
    const fling = flingVelocity([
      { x: 0, y: 0, t: 50 },
      { x: 30, y: 0, t: 50 },
    ]);
    expect(Number.isFinite(fling.vx)).toBe(true);
    expect(Math.abs(fling.vx)).toBeLessThanOrEqual(1350);
  });
});

describe("clamp helpers", () => {
  it("clamp is symmetric", () => {
    expect(clamp(-99, 8)).toBe(-8);
    expect(clamp(99, 8)).toBe(8);
  });

  it("clampRange keeps values inside", () => {
    expect(clampRange(5, 0.76, 1.18)).toBe(1.18);
    expect(clampRange(0.9, 0.76, 1.18)).toBe(0.9);
  });
});
