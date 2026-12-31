"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  bodyBuoyancyDelta,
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

/*
 * The sinking 404, rebuilt as a full aquarium: a 1D wave-column tank with
 * 3D-extruded 4-0-4 digits, a draggable glass document card and a "take me
 * home" pill, sea life on a sandy seabed, and a Liquid Glass control panel.
 * Every colour is hardcoded — this poster must never inherit the app theme.
 */

const COLS = 96;
const STIFFNESS = 128;
const DAMPING = 0.24;
const SPREAD = 0.24;
const GRAVITY = 820;
const EX_DEPTH = 13;
const EX_X = 0.72;
const EX_Y = 0.68;
const SPRITE_PAD = 16;

const BOOL_KEYS = ["waves", "caustics", "seaLife", "bubbles", "glassFx", "slowMo"] as const;
type BoolKey = (typeof BOOL_KEYS)[number];

type Body = {
  id: string;
  kind: "digit" | "dom";
  char: string;
  el: HTMLButtonElement | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  w: number;
  h: number;
  radius: number;
  density: number;
  mass: number;
  wasSubmerged: boolean;
};

type Bubble = { x: number; y: number; r: number; vy: number; wobble: number; wobbleSpd: number };
type Droplet = { x: number; y: number; vx: number; vy: number; r: number; life: number };
type Ring = { x: number; y: number; r: number; maxR: number; life: number };
type Kelp = {
  nx: number;
  height: number;
  width: number;
  phase: number;
  speed: number;
  hue: number;
  bend: number;
};
type Rock = { nx: number; rx: number; ry: number; tone: string };
type Fish = {
  size: number;
  body: string;
  fin: string;
  stripe: string;
  speed: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  tailPhase: number;
  turn: number;
};
type Minnow = { x: number; y: number; vx: number; vy: number; size: number; phase: number };

type DragState = {
  body: Body;
  offX: number;
  offY: number;
  startX: number;
  startY: number;
  moved: boolean;
  history: { x: number; y: number; t: number }[];
};

type SimState = {
  waves: boolean;
  caustics: boolean;
  seaLife: boolean;
  bubbles: boolean;
  glassFx: boolean;
  slowMo: boolean;
  waterLevelRatio: number;
  waveEnergy: number;
  buoyancyScale: number;
  clarity: number;
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Chunky block contours for the 4 and the 0, in body-local coordinates. */
function digitPath(ctx: CanvasRenderingContext2D, char: string, w: number, h: number) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  ctx.beginPath();
  if (char === "0") {
    const r = w * 0.44;
    roundRectPath(ctx, -hw + 4, -hh + 4, w - 8, h - 8, r);
    const t = w * 0.255;
    roundRectPath(ctx, -hw + t, -hh + t, w - t * 2, h - t * 2, r * 0.42);
  } else {
    const stroke = w * 0.255;
    const barY = hh * 0.14;
    const barH = stroke * 0.92;
    const rightX = hw - 6;
    const colX = rightX - stroke;
    const leftX = -hw + 2;
    const topY = -hh + 4;
    const botY = hh - 4;
    const diagTopX = colX - stroke * 0.85;

    ctx.moveTo(diagTopX, topY);
    ctx.lineTo(rightX, topY);
    ctx.lineTo(rightX, barY);
    ctx.lineTo(hw - 1, barY);
    ctx.lineTo(hw - 1, barY + barH);
    ctx.lineTo(rightX, barY + barH);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(colX, botY);
    ctx.lineTo(colX, barY + barH);
    ctx.lineTo(leftX, barY + barH);
    ctx.lineTo(leftX, barY + 4);
    ctx.closePath();

    ctx.moveTo(colX, topY + stroke * 1.18);
    ctx.lineTo(colX, barY);
    ctx.lineTo(leftX + stroke * 1.05, barY);
    ctx.closePath();
  }
}

/** The full extruded digit (shaded sides + lit face + highlight) as one sprite. */
function buildDigitSprite(char: string, w: number, h: number): HTMLCanvasElement {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((w + SPRITE_PAD * 2) * dpr);
  canvas.height = Math.ceil((h + SPRITE_PAD * 2) * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(SPRITE_PAD + w / 2, SPRITE_PAD + h / 2);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (let d = EX_DEPTH; d >= 1; d -= 1) {
    ctx.save();
    ctx.translate(d * EX_X, d * EX_Y);
    digitPath(ctx, char, w, h);
    const t = d / EX_DEPTH;
    ctx.fillStyle = `rgb(${Math.round(145 - t * 52)}, ${Math.round(189 - t * 54)}, ${Math.round(202 - t * 52)})`;
    ctx.fill("evenodd");
    ctx.restore();
  }
  digitPath(ctx, char, w, h);
  const face = ctx.createLinearGradient(-w * 0.45, -h * 0.5, w * 0.45, h * 0.5);
  face.addColorStop(0, "#eef9fb");
  face.addColorStop(0.55, "#d6ecf1");
  face.addColorStop(1, "#b6d8e1");
  ctx.fillStyle = face;
  ctx.fill("evenodd");
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
  ctx.stroke();
  return canvas;
}

export default function Sinking404() {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const stageRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const fgRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const stageEl = stageRef.current;
    const bgEl = bgRef.current;
    const fgEl = fgRef.current;
    const cardMaybe = cardRef.current;
    const pillMaybe = pillRef.current;
    if (!stageEl || !bgEl || !fgEl || !cardMaybe || !pillMaybe) return;
    const stage = stageEl;
    const bg = bgEl;
    const fg = fgEl;
    const cardEl = cardMaybe;
    const pillEl = pillMaybe;
    const bgCtx = bg.getContext("2d") as CanvasRenderingContext2D;
    const fgCtx = fg.getContext("2d") as CanvasRenderingContext2D;

    const controller = new AbortController();
    const signal = controller.signal;
    let raf = 0;
    let toastTimer: ReturnType<typeof setTimeout> | undefined;

    const state: SimState = {
      waves: true,
      caustics: true,
      seaLife: true,
      bubbles: true,
      glassFx: true,
      slowMo: false,
      waterLevelRatio: 0.48,
      waveEnergy: 1,
      buoyancyScale: 1,
      clarity: 0.72,
    };

    let W = window.innerWidth;
    let Hh = window.innerHeight;
    let DPR = Math.min(window.devicePixelRatio || 1, 2);

    const waterY = new Float32Array(COLS);
    const waterV = new Float32Array(COLS);
    let sloshTilt = 0;
    let sloshTiltVel = 0;
    let lastScreenX = window.screenX;
    let lastScreenY = window.screenY;
    let lastWinVelX = 0;
    let lastWinVelY = 0;

    const bubbles: Bubble[] = [];
    const droplets: Droplet[] = [];
    const rings: Ring[] = [];
    const kelps: Kelp[] = [];
    const rocks: Rock[] = [];
    const fishList: Fish[] = [];
    const school: Minnow[] = [];
    const crab = { x: 0.34, dir: 1, speed: 0.022, scurry: 0, legPhase: 0, clawPhase: 0, pauseTimer: 0 };

    let bodies: Body[] = [];
    let digitW = 108;
    let digitH = 142;
    const sprites: Record<string, HTMLCanvasElement> = {};
    let spriteSize = 140;

    let activeDrag: DragState | null = null;
    let isWaterSwiping = false;
    let lastPointer = { x: 0, y: 0, t: performance.now() };
    let simTime = 0;
    let lastTime = performance.now();

    function showToast(msg: string) {
      const toast = stage.querySelector<HTMLDivElement>(".s404-toast");
      if (!toast) return;
      toast.textContent = msg;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
    }

    function baseWaterY() {
      return Hh * (1 - state.waterLevelRatio);
    }

    function getSandY(x: number) {
      const nx = x / Math.max(1, W);
      const floorBase = Hh - Math.max(40, Hh * 0.068);
      const moundL = Math.exp(-Math.pow((nx - 0.14) / 0.16, 2)) * 26;
      const moundR = Math.exp(-Math.pow((nx - 0.87) / 0.18, 2)) * 32;
      const ripple = Math.sin(nx * Math.PI * 3.4 + 0.6) * 7 + Math.sin(nx * Math.PI * 7.2) * 3.5;
      return floorBase - moundL - moundR + ripple;
    }

    function getWaterSurfaceAt(x: number) {
      return waterSurfaceAt(x, waterY, W, sloshTilt);
    }

    function getWaterSlopeAt(x: number) {
      const dx = 18;
      return (getWaterSurfaceAt(x + dx) - getWaterSurfaceAt(x - dx)) / (dx * 2);
    }

    function splashAt(x: number, strength: number, spread = 4) {
      splashImpulse(waterV, x, W, strength, spread);
    }

    function spawnDroplets(x: number, y: number, power: number, count = 12) {
      for (let i = 0; i < count; i += 1) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.45;
        const spd = (90 + Math.random() * 230) * Math.min(2.2, Math.max(0.45, power));
        droplets.push({
          x: x + (Math.random() - 0.5) * 44,
          y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          r: 2 + Math.random() * 4.2,
          life: 1,
        });
      }
    }

    function spawnBubbles(x: number, y: number, count = 8, spreadX = 36) {
      if (!state.bubbles) return;
      for (let i = 0; i < count; i += 1) {
        bubbles.push({
          x: x + (Math.random() - 0.5) * spreadX,
          y: y + (Math.random() - 0.5) * 20,
          r: 1.8 + Math.random() * 4.4,
          vy: 38 + Math.random() * 68,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpd: 2 + Math.random() * 2.5,
        });
      }
    }

    function initEnvironment() {
      kelps.length = 0;
      const clusters = [
        { nx: 0.05, count: 4, hScale: 1.05 },
        { nx: 0.13, count: 3, hScale: 0.78 },
        { nx: 0.21, count: 2, hScale: 0.58 },
        { nx: 0.82, count: 3, hScale: 0.72 },
        { nx: 0.9, count: 4, hScale: 1.12 },
        { nx: 0.96, count: 3, hScale: 0.85 },
      ];
      for (const c of clusters) {
        for (let i = 0; i < c.count; i += 1) {
          kelps.push({
            nx: c.nx + (Math.random() - 0.5) * 0.036,
            height: (78 + Math.random() * 98) * c.hScale,
            width: 7 + Math.random() * 6,
            phase: Math.random() * Math.PI * 2,
            speed: 0.9 + Math.random() * 0.7,
            hue: 152 + Math.random() * 22,
            bend: 0,
          });
        }
      }

      rocks.length = 0;
      rocks.push(
        { nx: 0.06, rx: 64, ry: 34, tone: "#223135" },
        { nx: 0.15, rx: 46, ry: 22, tone: "#2d3f44" },
        { nx: 0.24, rx: 28, ry: 14, tone: "#3a4c50" },
        { nx: 0.76, rx: 30, ry: 15, tone: "#34464b" },
        { nx: 0.85, rx: 56, ry: 28, tone: "#26363b" },
        { nx: 0.94, rx: 72, ry: 38, tone: "#1e2c31" },
      );

      fishList.length = 0;
      const species = [
        { size: 17, body: "#3b8ec4", fin: "#7be0ef", stripe: "#1e4e72", speed: 52 },
        { size: 14, body: "#49a6d8", fin: "#a3eef8", stripe: "#22597d", speed: 64 },
        { size: 20, body: "#2c546e", fin: "#528099", stripe: "#162c3a", speed: 38 },
        { size: 16, body: "#346d8f", fin: "#72c8db", stripe: "#1d3c52", speed: 46 },
        { size: 13, body: "#29485d", fin: "#5e96b3", stripe: "#172834", speed: 58 },
      ];
      species.forEach((sp, i) => {
        const dir = i % 2 === 0 ? 1 : -1;
        fishList.push({
          ...sp,
          x: W * (0.18 + Math.random() * 0.64),
          y: baseWaterY() + 65 + Math.random() * Math.max(80, Hh - baseWaterY() - 150),
          vx: dir * sp.speed,
          vy: 0,
          targetY: baseWaterY() + 80 + Math.random() * Math.max(60, Hh - baseWaterY() - 160),
          tailPhase: Math.random() * Math.PI * 2,
          turn: dir,
        });
      });

      school.length = 0;
      const centerX = W * 0.66;
      const centerY = baseWaterY() + Math.max(70, (Hh - baseWaterY()) * 0.36);
      for (let i = 0; i < 14; i += 1) {
        school.push({
          x: centerX + (Math.random() - 0.5) * 110,
          y: centerY + (Math.random() - 0.5) * 44,
          vx: -48 + (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 12,
          size: 4.5 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
        });
      }

      bubbles.length = 0;
      for (let i = 0; i < 18; i += 1) {
        bubbles.push({
          x: Math.random() * W,
          y: baseWaterY() + 40 + Math.random() * Math.max(60, Hh - baseWaterY() - 80),
          r: 1.5 + Math.random() * 3.8,
          vy: 28 + Math.random() * 48,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpd: 1.6 + Math.random() * 2.2,
        });
      }
    }

    function initBodies(dropFromAbove = false) {
      const wy = baseWaterY();
      const s = digitW / 108;
      const gap = Math.round(146 * s);
      const drop = dropFromAbove ? 1 : 0;
      const centerX = W >= 900 ? W * 0.555 : W * 0.5;
      const cardW = cardEl.offsetWidth || 182;
      const cardH = cardEl.offsetHeight || 152;
      const pillW = pillEl.offsetWidth || 168;
      const pillH = pillEl.offsetHeight || 44;

      bodies = [
        {
          id: "d4a",
          kind: "digit",
          char: "4",
          el: null,
          x: centerX - gap,
          y: wy + 34 - drop * 200,
          vx: (Math.random() - 0.5) * 20,
          vy: drop ? 120 : 12,
          angle: -0.14,
          vAngle: 0.08,
          w: digitW,
          h: digitH,
          radius: digitW * 0.52,
          density: 0.58,
          mass: 1.35,
          wasSubmerged: !drop,
        },
        {
          id: "d0",
          kind: "digit",
          char: "0",
          el: null,
          x: centerX,
          y: wy + 58 - drop * 260,
          vx: (Math.random() - 0.5) * 16,
          vy: drop ? 90 : 18,
          angle: 0.08,
          vAngle: -0.05,
          w: digitW,
          h: digitH,
          radius: digitW * 0.52,
          density: 0.66,
          mass: 1.45,
          wasSubmerged: !drop,
        },
        {
          id: "d4b",
          kind: "digit",
          char: "4",
          el: null,
          x: centerX + gap,
          y: wy + 28 - drop * 320,
          vx: (Math.random() - 0.5) * 22,
          vy: drop ? 140 : 10,
          angle: 0.16,
          vAngle: -0.07,
          w: digitW,
          h: digitH,
          radius: digitW * 0.52,
          density: 0.55,
          mass: 1.35,
          wasSubmerged: !drop,
        },
        {
          id: "card",
          kind: "dom",
          char: "",
          el: cardEl,
          x: clampRange(centerX - Math.round(gap * 1.18), cardW * 0.5 + 10, W - cardW * 0.5 - 10),
          y: Math.min(Hh - cardH * 0.72, wy + 132),
          vx: 6,
          vy: drop ? 60 : 8,
          angle: -0.09,
          vAngle: 0.03,
          w: cardW,
          h: cardH,
          radius: Math.max(cardW, cardH) * 0.44,
          density: 0.72,
          mass: 1.2,
          wasSubmerged: true,
        },
        {
          id: "pill",
          kind: "dom",
          char: "",
          el: pillEl,
          x: clampRange(centerX + Math.round(gap * 0.16), pillW * 0.5 + 10, W - pillW * 0.5 - 10),
          y: Math.min(Hh - 96, wy + 146),
          vx: -8,
          vy: drop ? 45 : 6,
          angle: 0.06,
          vAngle: -0.04,
          w: pillW,
          h: pillH,
          radius: pillW * 0.36,
          density: 0.52,
          mass: 0.75,
          wasSubmerged: true,
        },
      ];
    }

    function buildSprites() {
      for (const ch of ["4", "0"]) sprites[ch] = buildDigitSprite(ch, digitW, digitH);
      spriteSize = digitW + SPRITE_PAD * 2;
    }

    function resize() {
      W = window.innerWidth;
      Hh = window.innerHeight;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [bg, fg]) {
        c.width = Math.round(W * DPR);
        c.height = Math.round(Hh * DPR);
        c.style.width = `${W}px`;
        c.style.height = `${Hh}px`;
      }
      bgCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
      fgCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const wy = baseWaterY();
      for (let i = 0; i < COLS; i += 1) {
        waterY[i] = wy;
        waterV[i] = 0;
      }
      initEnvironment();
      const scale = clampRange(Math.min(W / 1220, Hh / 760), 0.76, 1.18);
      digitW = Math.round(108 * scale);
      digitH = Math.round(142 * scale);
      buildSprites();
      if (bodies.length === 0) {
        initBodies(false);
      } else {
        for (const b of bodies) {
          b.x = Math.max(b.w * 0.5, Math.min(W - b.w * 0.5, b.x));
          b.y = Math.max(b.h * 0.5, Math.min(getSandY(b.x) - b.h * 0.3, b.y));
        }
      }
    }

    function shakeTank(power = 1) {
      sloshTiltVel += (Math.random() > 0.5 ? 1 : -1) * 520 * power;
      for (let i = 0; i < COLS; i += 1) {
        const side = i / (COLS - 1) - 0.5;
        waterV[i] += side * 980 * power + Math.sin(i * 0.45 + simTime * 3) * 180 * power;
      }
      for (const b of bodies) {
        if (activeDrag && activeDrag.body === b) continue;
        b.vx += (Math.random() - 0.5) * 420 * power;
        b.vy -= (140 + Math.random() * 210) * power;
        b.vAngle += (Math.random() - 0.5) * 4.5 * power;
      }
      spawnDroplets(W * 0.35, baseWaterY(), 1.15 * power, 10);
      spawnDroplets(W * 0.65, baseWaterY(), 1.15 * power, 10);
      spawnBubbles(W * 0.5, baseWaterY() + 70, 14, W * 0.55);
      crab.scurry = 1.6;
      for (const f of school) {
        f.vx += (Math.random() - 0.5) * 260;
        f.vy += (Math.random() - 0.5) * 160;
      }
    }

    function returnToSurface() {
      const wy = baseWaterY();
      for (const b of bodies) {
        if (activeDrag && activeDrag.body === b) continue;
        b.vy -= 420 + Math.random() * 140;
        b.vx += (Math.random() - 0.5) * 80;
        b.vAngle *= 0.4;
        splashAt(b.x, -260, 5);
        spawnBubbles(b.x, Math.min(getSandY(b.x) - 10, b.y + 15), 10, b.w * 0.7);
        if (b.y > wy - 12 + 120) b.vy -= 140;
      }
      showToast("Surfacing everything with a splash!");
    }

    function beginDrag(body: Body, clientX: number, clientY: number) {
      activeDrag = {
        body,
        offX: body.x - clientX,
        offY: body.y - clientY,
        startX: clientX,
        startY: clientY,
        moved: false,
        history: [{ x: clientX, y: clientY, t: performance.now() }],
      };
      body.vx = 0;
      body.vy = 0;
      body.vAngle *= 0.25;
      body.el?.classList.add("dragging");
      bg.style.cursor = "grabbing";
    }

    function handlePointerDown(e: PointerEvent) {
      if ((e.target as Element | null)?.closest?.(".s404-panel, .s404-nav, .s404-surface")) return;
      const px = e.clientX;
      const py = e.clientY;
      lastPointer = { x: px, y: py, t: performance.now() };
      for (let i = bodies.length - 1; i >= 0; i -= 1) {
        const b = bodies[i];
        if (hitTestRotated(b.x, b.y, b.angle, b.w, b.h, px, py)) {
          beginDrag(b, px, py);
          e.preventDefault();
          return;
        }
      }
      if (py >= baseWaterY() - 95) {
        isWaterSwiping = true;
        splashAt(px, 240, 4);
        spawnBubbles(px, Math.max(py, baseWaterY() + 18), 5, 24);
      }
    }

    function handlePointerMove(e: PointerEvent) {
      const px = e.clientX;
      const py = e.clientY;
      const now = performance.now();
      const dt = Math.max(8, now - lastPointer.t) / 1000;
      const mvx = (px - lastPointer.x) / dt;
      const mvy = (py - lastPointer.y) / dt;

      if (activeDrag) {
        const b = activeDrag.body;
        if (Math.hypot(px - activeDrag.startX, py - activeDrag.startY) > 7) activeDrag.moved = true;
        b.x = Math.max(30, Math.min(W - 30, px + activeDrag.offX));
        b.y = Math.max(30, Math.min(getSandY(b.x) - 24, py + activeDrag.offY));
        b.angle += (mvx * 0.00018 - b.angle) * 0.12;
        activeDrag.history.push({ x: px, y: py, t: now });
        if (activeDrag.history.length > 7) activeDrag.history.shift();
        const wy = getWaterSurfaceAt(b.x);
        if (Math.abs(b.y - wy) < b.h * 0.52 && Math.hypot(mvx, mvy) > 120) {
          splashAt(b.x, clampRange(mvy * 0.45, -420, 420), 4);
          if (Math.random() < 0.35) spawnBubbles(b.x, wy + 12, 2, b.w * 0.5);
        }
        e.preventDefault();
      } else if (isWaterSwiping) {
        splashAt(px, clampRange(mvy * 0.65 + Math.abs(mvx) * 0.18, -520, 520), 3);
        if (Math.random() < 0.25) spawnBubbles(px, Math.max(py, baseWaterY() + 14), 2, 18);
      } else {
        let overDigit = false;
        for (const b of bodies) {
          if (b.kind === "digit" && hitTestRotated(b.x, b.y, b.angle, b.w, b.h, px, py)) {
            overDigit = true;
            break;
          }
        }
        bg.style.cursor = overDigit ? "grab" : "default";
        const wy = getWaterSurfaceAt(px);
        if (Math.abs(py - wy) < 38 && Math.hypot(mvx, mvy) > 180) {
          splashAt(px, clampRange(mvy * 0.24, -220, 220), 2);
        }
      }
      lastPointer = { x: px, y: py, t: now };
    }

    function handlePointerUp() {
      if (activeDrag) {
        const { body, history, moved } = activeDrag;
        const fling = flingVelocity(history);
        body.vx = fling.vx;
        body.vy = fling.vy;
        body.vAngle = fling.spin;
        body.el?.classList.remove("dragging");
        if (body.id === "pill" && !moved) routerRef.current.push("/app");
        else if (body.id === "card" && !moved) showToast("Grab it and toss it in the waves!");
        activeDrag = null;
        bg.style.cursor = "default";
      }
      isWaterSwiping = false;
    }

    function handleKeyDown(e: KeyboardEvent) {
      if ((e.target as Element | null)?.closest?.("button, input, a, select, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        shakeTank(1);
      } else if (e.key === "r" || e.key === "R") {
        initBodies(true);
        shakeTank(0.5);
      }
    }

    function syncDomBodies() {
      for (const b of bodies) {
        if (b.kind === "dom" && b.el) {
          b.el.style.transform = `translate3d(${(b.x - b.w * 0.5).toFixed(2)}px, ${(b.y - b.h * 0.5).toFixed(2)}px, 0) rotate(${b.angle.toFixed(4)}rad)`;
        }
      }
    }

    function step(rawDt: number) {
      const dt = Math.min(0.032, rawDt) * (state.slowMo ? 0.42 : 1);
      simTime += dt;

      // Browser-window shake detection (screenX/Y velocity acceleration)
      const curSX = window.screenX;
      const curSY = window.screenY;
      const wvx = (curSX - lastScreenX) / Math.max(0.016, rawDt);
      const wvy = (curSY - lastScreenY) / Math.max(0.016, rawDt);
      const wax = wvx - lastWinVelX;
      const way = wvy - lastWinVelY;
      lastScreenX = curSX;
      lastScreenY = curSY;
      lastWinVelX = wvx;
      lastWinVelY = wvy;
      const shake = windowShakeImpulse(wax, way);
      if (shake.tiltKick !== 0 || shake.pushX !== 0 || shake.pushY !== 0) {
        sloshTiltVel += shake.tiltKick;
        for (const b of bodies) {
          if (activeDrag && activeDrag.body === b) continue;
          b.vx += shake.pushX;
          b.vy += shake.pushY;
        }
        if (shake.splashStrength > 0) splashAt(W * shake.splashX, shake.splashStrength, 7);
      }

      // Slosh tilt spring
      sloshTiltVel += -sloshTilt * 22 * dt;
      sloshTiltVel *= Math.pow(0.18, dt);
      sloshTilt = clampRange(sloshTilt + sloshTiltVel * dt, -180, 180);

      // Wave columns
      const targetY = baseWaterY();
      for (let i = 0; i < COLS; i += 1) {
        const swell = state.waves
          ? (Math.sin(i * 0.16 + simTime * 1.45) * 6.2 + Math.sin(i * 0.34 - simTime * 2.15) * 3.1) *
            state.waveEnergy
          : 0;
        const next = waveSpringStep(waterY[i], waterV[i], dt, targetY + swell, STIFFNESS, DAMPING);
        waterY[i] = next.y;
        waterV[i] = next.v;
      }
      propagateWaves(waterY, waterV, dt, SPREAD, 4, 18);

      // Rigid bodies
      for (const b of bodies) {
        if (activeDrag && activeDrag.body === b) continue;
        const wy = getWaterSurfaceAt(b.x);
        const slope = getWaterSlopeAt(b.x);
        const top = b.y - b.h * 0.5;
        const bottom = b.y + b.h * 0.5;
        const submerged = Math.max(0, Math.min(1, (bottom - wy) / b.h));

        const isMostlyIn = submerged > 0.12;
        if (isMostlyIn && !b.wasSubmerged && b.vy > 90) {
          const impact = Math.min(1.9, b.vy / 340);
          splashAt(b.x, b.vy * 1.15, 6);
          spawnDroplets(b.x, wy, impact, Math.round(9 + impact * 10));
          spawnBubbles(b.x, wy + 18, Math.round(6 + impact * 9), b.w * 0.78);
          rings.push({ x: b.x, y: wy, r: 10, maxR: b.w * 1.2, life: 1 });
          if (Math.abs(b.x - crab.x * W) < 180) crab.scurry = 1.4;
          for (const f of school) {
            const dx = f.x - b.x;
            const dy = f.y - wy;
            const d = Math.hypot(dx, dy);
            if (d < 210 && d > 1) {
              f.vx += (dx / d) * 190 * impact;
              f.vy += (dy / d) * 140 * impact;
            }
          }
        } else if (!isMostlyIn && b.wasSubmerged && b.vy < -150) {
          splashAt(b.x, b.vy * 0.45, 4);
          spawnDroplets(b.x, wy, 0.75, 7);
        }
        b.wasSubmerged = isMostlyIn;

        b.vy += bodyBuoyancyDelta(GRAVITY, b.density, state.buoyancyScale, submerged, dt);

        if (submerged > 0) {
          b.vx += slope * 210 * submerged * dt;
          const waveAngleTarget = Math.atan(slope) * 0.85 + Math.sin(simTime * 1.5 + b.x * 0.01) * 0.07;
          b.vAngle += (waveAngleTarget - b.angle) * 7.5 * submerged * dt;
          b.vx *= Math.pow(0.14, dt);
          b.vy *= Math.pow(0.08, dt);
          b.vAngle *= Math.pow(0.1, dt);
          if (Math.hypot(b.vx, b.vy) > 65) splashAt(b.x, b.vy * 0.045, 3);
        } else {
          b.vx *= Math.pow(0.86, dt);
          b.vAngle *= Math.pow(0.75, dt);
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += b.vAngle * dt;

        const minX = b.w * 0.5 + 8;
        const maxX = W - b.w * 0.5 - 8;
        if (b.x < minX) {
          b.x = minX;
          b.vx = Math.abs(b.vx) * 0.55;
          b.vAngle += 0.4;
        } else if (b.x > maxX) {
          b.x = maxX;
          b.vx = -Math.abs(b.vx) * 0.55;
          b.vAngle -= 0.4;
        }
        if (top < 6) {
          b.y = 6 + b.h * 0.5;
          b.vy = Math.abs(b.vy) * 0.35;
        }
        const sandY = getSandY(b.x);
        if (b.y + b.h * 0.45 > sandY) {
          b.y = sandY - b.h * 0.45;
          if (b.vy > 40) b.vy = -b.vy * 0.25;
          else b.vy = 0;
          b.vx *= 0.85;
          b.vAngle *= 0.72;
        }
      }

      // Body-body separation + impulse
      for (let i = 0; i < bodies.length; i += 1) {
        for (let j = i + 1; j < bodies.length; j += 1) {
          const a = bodies[i];
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = (a.radius + b.radius) * 0.86;
          if (dist > 0.001 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            const aDragged = activeDrag?.body === a;
            const bDragged = activeDrag?.body === b;
            if (!aDragged) {
              a.x -= nx * overlap;
              a.y -= ny * overlap;
            }
            if (!bDragged) {
              b.x += nx * overlap;
              b.y += ny * overlap;
            }
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const rel = rvx * nx + rvy * ny;
            if (rel < 0) {
              const impulse = (-1.28 * rel) / (1 / a.mass + 1 / b.mass);
              if (!aDragged) {
                a.vx -= (impulse / a.mass) * nx;
                a.vy -= (impulse / a.mass) * ny;
                a.vAngle += (nx * rvy - ny * rvx) * 0.002;
              }
              if (!bDragged) {
                b.vx += (impulse / b.mass) * nx;
                b.vy += (impulse / b.mass) * ny;
                b.vAngle -= (nx * rvy - ny * rvx) * 0.002;
              }
            }
          }
        }
      }

      // Ambient bubbles
      if (state.bubbles && Math.random() < dt * 8) {
        const x = Math.random() * W;
        bubbles.push({
          x,
          y: getSandY(x) - 6,
          r: 1.5 + Math.random() * 3.6,
          vy: 30 + Math.random() * 52,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpd: 1.8 + Math.random() * 2.2,
        });
      }
      for (let i = bubbles.length - 1; i >= 0; i -= 1) {
        const bb = bubbles[i];
        bb.wobble += bb.wobbleSpd * dt;
        bb.x += Math.sin(bb.wobble) * 18 * dt;
        bb.y -= bb.vy * dt;
        const wy = getWaterSurfaceAt(bb.x);
        if (bb.y <= wy + 2) {
          if (Math.random() < 0.35) rings.push({ x: bb.x, y: wy, r: 2, maxR: 12 + bb.r * 3, life: 0.7 });
          bubbles.splice(i, 1);
        }
      }

      // Droplets
      for (let i = droplets.length - 1; i >= 0; i -= 1) {
        const d = droplets[i];
        d.vy += 860 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt * 0.7;
        if (d.vy > 0 && d.y >= getWaterSurfaceAt(d.x)) {
          splashAt(d.x, Math.min(90, d.vy * 0.14), 2);
          droplets.splice(i, 1);
        } else if (d.life <= 0 || d.x < -30 || d.x > W + 30) {
          droplets.splice(i, 1);
        }
      }

      // Surface rings
      for (let i = rings.length - 1; i >= 0; i -= 1) {
        const r = rings[i];
        r.r += (r.maxR - r.r) * Math.min(1, dt * 6);
        r.life -= dt * 1.45;
        if (r.life <= 0) rings.splice(i, 1);
      }

      // Sea life
      if (state.seaLife) {
        crab.clawPhase += dt * (crab.scurry > 0 ? 11 : 2.6);
        if (crab.scurry > 0) crab.scurry = Math.max(0, crab.scurry - dt);
        if (crab.pauseTimer > 0 && crab.scurry <= 0) {
          crab.pauseTimer -= dt;
        } else {
          const mult = crab.scurry > 0 ? 3.2 : 1;
          crab.x += crab.dir * crab.speed * mult * dt;
          crab.legPhase += dt * 9 * mult;
          if (crab.x < 0.22) {
            crab.x = 0.22;
            crab.dir = 1;
          }
          if (crab.x > 0.62) {
            crab.x = 0.62;
            crab.dir = -1;
          }
          if (Math.random() < dt * 0.35 && crab.scurry <= 0) {
            crab.pauseTimer = 0.9 + Math.random() * 1.4;
            if (Math.random() < 0.5) crab.dir *= -1;
          }
        }

        for (const f of fishList) {
          f.tailPhase += dt * (7 + Math.abs(f.vx) * 0.08);
          f.x += f.vx * dt;
          f.y += (f.targetY - f.y) * dt * 0.9 + Math.sin(simTime * 2 + f.size) * 8 * dt;
          const wy = getWaterSurfaceAt(f.x);
          const floor = getSandY(f.x) - 34;
          f.y = Math.max(wy + 32, Math.min(floor, f.y));
          if (f.x < 30 && f.vx < 0) f.vx = Math.abs(f.vx);
          if (f.x > W - 30 && f.vx > 0) f.vx = -Math.abs(f.vx);
          if (Math.random() < dt * 0.35) {
            f.targetY = wy + 44 + Math.random() * Math.max(40, floor - wy - 64);
          }
          f.turn += ((f.vx >= 0 ? 1 : -1) - f.turn) * Math.min(1, dt * 8);
        }

        let avgX = 0;
        let avgY = 0;
        let avgVx = 0;
        let avgVy = 0;
        for (const f of school) {
          avgX += f.x;
          avgY += f.y;
          avgVx += f.vx;
          avgVy += f.vy;
        }
        avgX /= school.length;
        avgY /= school.length;
        avgVx /= school.length;
        avgVy /= school.length;

        for (const f of school) {
          f.phase += dt * 13;
          f.vx += (avgX - f.x) * 0.38 * dt + (avgVx - f.vx) * 1.1 * dt;
          f.vy += (avgY - f.y) * 0.48 * dt + (avgVy - f.vy) * 1.1 * dt;
          for (const o of school) {
            if (o === f) continue;
            const dx = f.x - o.x;
            const dy = f.y - o.y;
            const d = Math.hypot(dx, dy);
            if (d < 22 && d > 0.1) {
              f.vx += (dx / d) * 120 * dt;
              f.vy += (dy / d) * 120 * dt;
            }
          }
          const wy = getWaterSurfaceAt(f.x);
          const floor = getSandY(f.x) - 38;
          if (f.x < 90) f.vx += 240 * dt;
          if (f.x > W - 90) f.vx -= 240 * dt;
          if (f.y < wy + 34) f.vy += 260 * dt;
          if (f.y > floor) f.vy -= 260 * dt;
          const spd = Math.hypot(f.vx, f.vy);
          if (spd > 135) {
            f.vx = (f.vx / spd) * 135;
            f.vy = (f.vy / spd) * 135;
          }
          if (spd < 38) {
            f.vx = (f.vx / (spd || 1)) * 42;
          }
          f.x += f.vx * dt;
          f.y += f.vy * dt;
        }
      }

      // Kelp bend follows the slosh
      for (const k of kelps) {
        const targetBend = sloshTilt * 0.25 + Math.sin(simTime * k.speed + k.phase) * 14;
        k.bend += (targetBend - k.bend) * Math.min(1, dt * 4);
      }

      syncDomBodies();
    }

    function traceWaterPath(ctx: CanvasRenderingContext2D) {
      ctx.beginPath();
      ctx.moveTo(0, Hh);
      for (let i = 0; i < COLS; i += 1) {
        const x = (i / (COLS - 1)) * W;
        ctx.lineTo(x, waterY[i] + tiltOffset(i, COLS, sloshTilt));
      }
      ctx.lineTo(W, Hh);
      ctx.closePath();
    }

    function traceSurfaceLine(ctx: CanvasRenderingContext2D) {
      ctx.beginPath();
      for (let i = 0; i < COLS; i += 1) {
        const x = (i / (COLS - 1)) * W;
        const y = waterY[i] + tiltOffset(i, COLS, sloshTilt);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }

    function drawLightRays(ctx: CanvasRenderingContext2D) {
      const wy = baseWaterY();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, wy - 6, W, Hh - wy + 6);
      ctx.clip();
      for (let i = 0; i < 6; i += 1) {
        const bx = W * (0.12 + i * 0.15) + Math.sin(simTime * 0.35 + i * 1.7) * 55;
        const sway = Math.sin(simTime * 0.5 + i) * 0.06;
        const grad = ctx.createLinearGradient(bx, wy, bx + sway * 260, Hh);
        grad.addColorStop(0, `rgba(190, 244, 252, ${0.09 + (i % 2) * 0.045})`);
        grad.addColorStop(1, "rgba(190, 244, 252, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx - 16, wy);
        ctx.lineTo(bx + 16, wy);
        ctx.lineTo(bx + 150 + sway * 260, Hh);
        ctx.lineTo(bx - 30 + sway * 260, Hh);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawRocks(ctx: CanvasRenderingContext2D) {
      for (const r of rocks) {
        const x = r.nx * W;
        const y = getSandY(x) + r.ry * 0.42;
        const grad = ctx.createRadialGradient(x - r.rx * 0.25, y - r.ry * 0.7, 2, x, y, r.rx * 1.25);
        grad.addColorStop(0, r.tone);
        grad.addColorStop(1, "rgba(12, 20, 24, 0.94)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(x, y, r.rx, r.ry, 0, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(x - r.rx, y - 2, r.rx * 2, 18);
      }
    }

    function drawKelp(ctx: CanvasRenderingContext2D) {
      for (const k of kelps) {
        const x = k.nx * W;
        const y = getSandY(x) + 10;
        const sway = k.bend;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + sway * 0.5, y - k.height * 0.55, x + sway, y - k.height);
        ctx.lineWidth = k.width;
        ctx.lineCap = "round";
        ctx.strokeStyle = `hsla(${k.hue}, 42%, 34%, 0.82)`;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 2, y);
        ctx.quadraticCurveTo(x + 2 + sway * 0.5, y - k.height * 0.5, x + 2 + sway, y - k.height * 0.92);
        ctx.lineWidth = k.width * 0.5;
        ctx.strokeStyle = `hsla(${k.hue}, 46%, 44%, 0.6)`;
        ctx.stroke();
      }
    }

    function drawSeabed(ctx: CanvasRenderingContext2D) {
      ctx.beginPath();
      ctx.moveTo(0, Hh);
      for (let x = 0; x <= W; x += Math.max(12, W / 80)) {
        ctx.lineTo(x, getSandY(x));
      }
      ctx.lineTo(W, Hh);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, Hh - Math.max(40, Hh * 0.068) - 42, 0, Hh);
      grad.addColorStop(0, "#d8c8aa");
      grad.addColorStop(0.5, "#beac8d");
      grad.addColorStop(1, "#8c7a5f");
      ctx.fillStyle = grad;
      ctx.fill();

      if (state.caustics) {
        ctx.save();
        ctx.clip();
        for (let i = 0; i < 16; i += 1) {
          const cx = ((i * 73.3) % W) + Math.sin(simTime * 0.6 + i) * 10;
          const cy = getSandY(cx) + 8 + ((i * 17.7) % 26);
          const w = 26 + ((i * 29) % 30);
          const pulse = 0.05 + 0.045 * Math.sin(simTime * 1.3 + i * 2.1);
          ctx.fillStyle = `rgba(240, 250, 240, ${Math.max(0.02, pulse).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(cx, cy, w, 5.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawCrab(ctx: CanvasRenderingContext2D) {
      const x = crab.x * W;
      const y = getSandY(x) - 8;
      const legSwing = Math.sin(crab.legPhase) * 5;
      ctx.strokeStyle = "#7c3d24";
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i += 1) {
        const off = (i - 1) * 9;
        const swing = i % 2 === 0 ? legSwing : -legSwing;
        ctx.beginPath();
        ctx.moveTo(x + off, y + 2);
        ctx.lineTo(x + off - 4, y + 10 + swing);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + off, y + 2);
        ctx.lineTo(x + off + 4, y + 10 - swing);
        ctx.stroke();
      }
      ctx.fillStyle = "#e0603a";
      ctx.beginPath();
      ctx.ellipse(x, y, 15, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const clawLift = Math.sin(crab.clawPhase) * 3;
      ctx.strokeStyle = "#c14f2c";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(x - 14, y - 2);
      ctx.lineTo(x - 22, y - 8 - clawLift);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 14, y - 2);
      ctx.lineTo(x + 22, y - 8 + clawLift);
      ctx.stroke();
      ctx.fillStyle = "#e0603a";
      ctx.beginPath();
      ctx.ellipse(x - 23, y - 10 - clawLift, 4.4, 3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + 23, y - 10 + clawLift, 4.4, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2b130b";
      ctx.beginPath();
      ctx.arc(x - 4, y - 6, 1.5, 0, Math.PI * 2);
      ctx.arc(x + 4, y - 6, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawFish(ctx: CanvasRenderingContext2D, f: Fish) {
      const wag = Math.sin(f.tailPhase) * 4;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.turn, 1);
      const tilt = Math.atan2(f.vy * f.turn, Math.max(24, Math.abs(f.vx))) * 0.5;
      ctx.rotate(tilt);
      ctx.fillStyle = f.body;
      ctx.beginPath();
      ctx.ellipse(0, 0, f.size, f.size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = f.fin;
      ctx.beginPath();
      ctx.moveTo(-f.size * 0.8, 0);
      ctx.lineTo(-f.size * 1.5, -f.size * 0.5 + wag);
      ctx.lineTo(-f.size * 1.5, f.size * 0.5 + wag);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -f.size * 0.36);
      ctx.lineTo(f.size * 0.2, -f.size * 0.85);
      ctx.lineTo(f.size * 0.45, -f.size * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = f.stripe;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-f.size * 0.1, -f.size * 0.3);
      ctx.quadraticCurveTo(f.size * 0.2, 0, -f.size * 0.1, f.size * 0.3);
      ctx.stroke();
      ctx.fillStyle = "#0c1620";
      ctx.beginPath();
      ctx.arc(f.size * 0.55, -f.size * 0.12, f.size * 0.09 + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSchool(ctx: CanvasRenderingContext2D) {
      for (const f of school) {
        const flick = Math.sin(f.phase) * 1.4;
        ctx.save();
        ctx.translate(f.x, f.y);
        const ang = Math.atan2(f.vy, f.vx);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(214, 238, 248, 0.85)";
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size * 1.6, f.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(160, 200, 220, 0.9)";
        ctx.beginPath();
        ctx.moveTo(-f.size * 1.4, 0);
        ctx.lineTo(-f.size * 2.2, -f.size * 0.5 + flick);
        ctx.lineTo(-f.size * 2.2, f.size * 0.5 + flick);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(30, 52, 64, 0.85)";
        ctx.beginPath();
        ctx.arc(f.size * 1.1, 0, f.size * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawDigitBody(b: Body) {
      const sandY = getSandY(b.x);
      const heightAbove = Math.max(0, sandY - b.y);
      const shadowAlpha = Math.max(0.05, 0.26 - heightAbove * 0.00055);
      bgCtx.fillStyle = `rgba(12, 34, 40, ${shadowAlpha.toFixed(3)})`;
      bgCtx.beginPath();
      bgCtx.ellipse(b.x, sandY + 4, b.w * 0.56, 11, 0, 0, Math.PI * 2);
      bgCtx.fill();
      const sprite = sprites[b.char];
      if (!sprite) return;
      bgCtx.save();
      bgCtx.translate(b.x, b.y);
      bgCtx.rotate(b.angle);
      bgCtx.drawImage(sprite, -spriteSize / 2, -spriteSize / 2, spriteSize, spriteSize);
      bgCtx.restore();
    }

    function render() {
      bgCtx.clearRect(0, 0, W, Hh);
      fgCtx.clearRect(0, 0, W, Hh);
      const wy = baseWaterY();
      const alphaBase = 1.08 - state.clarity * 0.65;

      // deep water body
      bgCtx.save();
      traceWaterPath(bgCtx);
      const deep = bgCtx.createLinearGradient(0, wy - 30, 0, Hh);
      deep.addColorStop(0, `rgba(74, 168, 184, ${(0.44 + alphaBase * 0.25).toFixed(3)})`);
      deep.addColorStop(0.32, `rgba(42, 108, 122, ${(0.66 + alphaBase * 0.18).toFixed(3)})`);
      deep.addColorStop(0.82, "rgba(26, 68, 78, 0.9)");
      deep.addColorStop(1, "rgba(18, 46, 54, 0.96)");
      bgCtx.fillStyle = deep;
      bgCtx.fill();
      bgCtx.restore();

      drawLightRays(bgCtx);

      bgCtx.save();
      traceWaterPath(bgCtx);
      bgCtx.clip();
      drawRocks(bgCtx);
      drawKelp(bgCtx);
      drawSeabed(bgCtx);
      if (state.seaLife) {
        drawCrab(bgCtx);
        drawSchool(bgCtx);
        for (const f of fishList) drawFish(bgCtx, f);
      }
      bgCtx.restore();

      for (const b of bodies) {
        if (b.kind === "digit") drawDigitBody(b);
      }

      // translucent front-water glaze so submerged halves look underwater
      fgCtx.save();
      traceWaterPath(fgCtx);
      const front = fgCtx.createLinearGradient(0, wy - 10, 0, Hh);
      front.addColorStop(0, `rgba(116, 218, 232, ${(0.2 + alphaBase * 0.12).toFixed(3)})`);
      front.addColorStop(0.38, `rgba(54, 134, 148, ${(0.22 + alphaBase * 0.14).toFixed(3)})`);
      front.addColorStop(1, `rgba(22, 62, 72, ${(0.34 + alphaBase * 0.16).toFixed(3)})`);
      fgCtx.fillStyle = front;
      fgCtx.fill();

      if (state.bubbles) {
        fgCtx.save();
        traceWaterPath(fgCtx);
        fgCtx.clip();
        for (const bb of bubbles) {
          fgCtx.beginPath();
          fgCtx.arc(bb.x, bb.y, bb.r, 0, Math.PI * 2);
          fgCtx.fillStyle = "rgba(202, 248, 255, 0.22)";
          fgCtx.fill();
          fgCtx.lineWidth = 1;
          fgCtx.strokeStyle = "rgba(235, 252, 255, 0.62)";
          fgCtx.stroke();
          fgCtx.beginPath();
          fgCtx.arc(bb.x - bb.r * 0.32, bb.y - bb.r * 0.32, bb.r * 0.26, 0, Math.PI * 2);
          fgCtx.fillStyle = "rgba(255, 255, 255, 0.85)";
          fgCtx.fill();
        }
        fgCtx.restore();
      }
      fgCtx.restore();

      // meniscus line
      fgCtx.save();
      traceSurfaceLine(fgCtx);
      fgCtx.lineWidth = 5.5;
      fgCtx.strokeStyle = "rgba(92, 206, 224, 0.36)";
      fgCtx.stroke();
      traceSurfaceLine(fgCtx);
      fgCtx.lineWidth = 2.4;
      const lineGrad = fgCtx.createLinearGradient(0, wy - 20, W, wy + 20);
      lineGrad.addColorStop(0, "rgba(130, 232, 244, 0.85)");
      lineGrad.addColorStop(0.5, "rgba(232, 253, 255, 0.98)");
      lineGrad.addColorStop(1, "rgba(124, 224, 238, 0.85)");
      fgCtx.strokeStyle = lineGrad;
      fgCtx.stroke();
      fgCtx.restore();

      for (const r of rings) {
        fgCtx.save();
        fgCtx.strokeStyle = `rgba(218, 252, 255, ${Math.max(0, r.life * 0.65).toFixed(3)})`;
        fgCtx.lineWidth = 1.6;
        fgCtx.beginPath();
        fgCtx.ellipse(r.x, r.y, r.r, Math.max(2, r.r * 0.14), 0, 0, Math.PI * 2);
        fgCtx.stroke();
        fgCtx.restore();
      }

      for (const d of droplets) {
        fgCtx.save();
        fgCtx.globalAlpha = Math.max(0, Math.min(1, d.life));
        fgCtx.fillStyle = "#c8f6fc";
        fgCtx.beginPath();
        fgCtx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        fgCtx.fill();
        fgCtx.restore();
      }
    }

    function loop(now: number) {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      step(rawDt);
      render();
      raf = requestAnimationFrame(loop);
    }

    function bindPanel() {
      const panel = stage.querySelector<HTMLDivElement>(".s404-panel");
      const collapse = panel?.querySelector<HTMLButtonElement>(".s404-collapse");
      collapse?.addEventListener(
        "click",
        () => {
          const collapsed = panel!.classList.toggle("collapsed");
          collapse.setAttribute("aria-expanded", String(!collapsed));
        },
        { signal },
      );

      panel?.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((btn) => {
        btn.addEventListener(
          "click",
          () => {
            const key = btn.dataset.key as BoolKey;
            state[key] = !state[key];
            btn.classList.toggle("active", state[key]);
            if (key === "glassFx") stage.classList.toggle("no-glass-fx", !state.glassFx);
            if (key === "bubbles" && !state.bubbles) bubbles.length = 0;
          },
          { signal },
        );
      });

      const bindSlider = (id: string, apply: (v: number) => void, fmt: (v: number) => string) => {
        const input = document.getElementById(id) as HTMLInputElement | null;
        const val = document.getElementById(`${id}-val`);
        if (!input) return;
        input.addEventListener(
          "input",
          () => {
            const v = Number(input.value);
            apply(v);
            if (val) val.textContent = fmt(v);
          },
          { signal },
        );
      };
      bindSlider(
        "s404-slider-level",
        (v) => {
          state.waterLevelRatio = v / 100;
        },
        (v) => `${v}%`,
      );
      bindSlider(
        "s404-slider-wave",
        (v) => {
          state.waveEnergy = v / 100;
        },
        (v) => `${(v / 100).toFixed(1)}×`,
      );
      bindSlider(
        "s404-slider-buoy",
        (v) => {
          state.buoyancyScale = v / 100;
        },
        (v) => `${(v / 100).toFixed(1)}×`,
      );
      bindSlider(
        "s404-slider-clarity",
        (v) => {
          state.clarity = v / 100;
        },
        (v) => `${v}%`,
      );

      panel?.querySelector<HTMLButtonElement>(".s404-btn-shake")?.addEventListener("click", () => shakeTank(1.05), { signal });
      panel?.querySelector<HTMLButtonElement>(".s404-btn-drop")?.addEventListener(
        "click",
        () => {
          initBodies(true);
          showToast("Dropping 404 back into the tank!");
        },
        { signal },
      );
      panel?.querySelector<HTMLButtonElement>(".s404-btn-reset")?.addEventListener(
        "click",
        () => {
          state.waves = true;
          state.caustics = true;
          state.seaLife = true;
          state.bubbles = true;
          state.glassFx = true;
          state.slowMo = false;
          state.waterLevelRatio = 0.48;
          state.waveEnergy = 1;
          state.buoyancyScale = 1;
          state.clarity = 0.72;
          stage.classList.remove("no-glass-fx");
          const setSlider = (id: string, value: string) => {
            const input = document.getElementById(id) as HTMLInputElement | null;
            const val = document.getElementById(`${id}-val`);
            if (input) input.value = value.replace(/[^\d.]/g, "");
            if (val) val.textContent = value;
          };
          setSlider("s404-slider-level", "48%");
          setSlider("s404-slider-wave", "1.0×");
          setSlider("s404-slider-buoy", "1.0×");
          setSlider("s404-slider-clarity", "72%");
          panel.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((b) => {
            b.classList.toggle("active", state[b.dataset.key as BoolKey]);
          });
          initBodies(false);
          shakeTank(0.35);
          showToast("Controls reset.");
        },
        { signal },
      );

      stage.querySelector<HTMLButtonElement>(".s404-surface")?.addEventListener("click", returnToSurface, { signal });
      stage.querySelector<HTMLButtonElement>(".s404-brand")?.addEventListener("click", returnToSurface, { signal });
    }


    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resize();
    syncDomBodies();
    const panelEl = stage.querySelector<HTMLDivElement>(".s404-panel");
    if (panelEl && window.innerWidth <= 780) {
      panelEl.classList.add("collapsed");
      panelEl.querySelector<HTMLButtonElement>(".s404-collapse")?.setAttribute("aria-expanded", "false");
    }

    if (reduced) {
      render();
      const onResizeStatic = () => {
        resize();
        render();
        syncDomBodies();
      };
      window.addEventListener("resize", onResizeStatic, { signal });
      return () => {
        controller.abort();
        clearTimeout(toastTimer);
      };
    }

    bindPanel();
    window.addEventListener("pointerdown", handlePointerDown, { signal, passive: false });
    window.addEventListener("pointermove", handlePointerMove, { signal, passive: false });
    window.addEventListener("pointerup", handlePointerUp, { signal });
    window.addEventListener("pointercancel", handlePointerUp, { signal });
    window.addEventListener("keydown", handleKeyDown, { signal });
    window.addEventListener("resize", () => resize(), { signal });

    pillEl.addEventListener(
      "pointerdown",
      (e) => {
        const body = bodies.find((b) => b.id === "pill");
        if (body) {
          beginDrag(body, e.clientX, e.clientY);
          e.stopPropagation();
          e.preventDefault();
        }
      },
      { signal },
    );
    cardEl.addEventListener(
      "pointerdown",
      (e) => {
        const body = bodies.find((b) => b.id === "card");
        if (body) {
          beginDrag(body, e.clientX, e.clientY);
          e.stopPropagation();
          e.preventDefault();
        }
      },
      { signal },
    );
    pillEl.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          routerRef.current.push("/app");
        }
      },
      { signal },
    );
    cardEl.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter") showToast("Grab it and toss it in the waves!");
      },
      { signal },
    );

    const openRipple = setTimeout(() => shakeTank(0.38), 180);
    raf = requestAnimationFrame(loop);
    return () => {
      controller.abort();
      cancelAnimationFrame(raf);
      clearTimeout(openRipple);
      clearTimeout(toastTimer);
    };
  }, []);

  return (
    <div ref={stageRef} className="s404-shell">
      <canvas
        ref={bgRef}
        className="s404-canvas s404-canvas-bg"
        role="img"
        aria-label="Interactive underwater 404 scene — drag the digits, shake the window"
      />

      <main className="s404-hero" aria-live="polite">
        <p className="s404-kicker">404 · nothing lives at this address</p>
        <h1 className="s404-hero-title">this page sank.</h1>
        <p className="s404-hero-sub">
          Give the window a shake to stir the water,
          <br />
          or fish a digit out and toss it back in.
        </p>
      </main>

      <div className="s404-objects">
        <button ref={cardRef} type="button" className="s404-obj s404-card" aria-label="Draggable document card — grab it and toss it">
          <span className="s404-card-thumb" aria-hidden>
            <svg viewBox="0 0 140 82" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
              <rect width="140" height="82" fill="#f7f3ea" />
              <rect x="16" y="12" width="44" height="8" rx="4" fill="#0530c7" opacity="0.9" />
              <rect x="16" y="28" width="108" height="4" rx="2" fill="#d9d4c6" />
              <rect x="16" y="37" width="92" height="4" rx="2" fill="#d9d4c6" />
              <rect x="16" y="46" width="108" height="4" rx="2" fill="#d9d4c6" />
              <rect x="16" y="55" width="64" height="5" rx="2.5" fill="#f09713" opacity="0.75" />
              <rect x="16" y="66" width="100" height="4" rx="2" fill="#d9d4c6" />
            </svg>
            <span className="s404-card-badge">pdf</span>
          </span>
          <span className="s404-card-body">
            <span className="s404-card-title">systems-lecture-7.pdf</span>
            <span className="s404-card-meta">34 pages · 61 chunks</span>
          </span>
        </button>

        <button ref={pillRef} type="button" className="s404-obj s404-pill" aria-label="Take me home — also draggable">
          <span>take me home</span>
          <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
            <path
              d="M3.5 9h10.5M9.8 4.8L14 9l-4.2 4.2"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      <canvas ref={fgRef} className="s404-canvas s404-canvas-fg" aria-hidden />

      <header className="s404-nav">
        <button type="button" className="s404-brand" aria-label="shelf — splash everything back up">
          <span className="s404-brand-mark" aria-hidden>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
              <path
                d="M12 2.8C12 2.8 5.8 9.6 5.8 14.3A6.2 6.2 0 1 0 18.2 14.3C18.2 9.6 12 2.8 12 2.8Z"
                fill="currentColor"
                opacity="0.95"
              />
              <path d="M9.6 14.4c0 1.4 1 2.6 2.4 2.8" stroke="#111316" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <span className="s404-brand-name">shelf</span>
        </button>
        <nav className="s404-nav-links" aria-label="Primary">
          <Link href="/app" className="s404-nav-link">
            your shelves
          </Link>
          <Link href="/" className="s404-nav-link">
            start over
          </Link>
          <Link href="/app" className="s404-nav-cta">
            Open your shelf
          </Link>
        </nav>
      </header>

      <button type="button" className="s404-surface">
        Return to the surface
      </button>

      <aside className="s404-panel" aria-label="Liquid Glass water controls">
        <div className="s404-panel-header">
          <div className="s404-panel-title-wrap">
            <span className="s404-dot" aria-hidden />
            <span className="s404-panel-title">Liquid Glass</span>
          </div>
          <button type="button" className="s404-collapse" title="Collapse / expand controls" aria-expanded={true}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden>
              <path
                d="M4 6l4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        <div className="s404-panel-content">
          <div className="s404-tiles">
            <button type="button" className="s404-tile active" data-key="waves">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <path
                  d="M2 7c2-2.2 4-2.2 6 0s4 2.2 6 0 2-1 2-1M2 12c2-2.2 4-2.2 6 0s4 2.2 6 0 2-1 2-1"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              <span>Waves</span>
            </button>
            <button type="button" className="s404-tile active" data-key="caustics">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.6" />
                <path
                  d="M9 2v2M9 14v2M2 9h2M14 9h2M4.1 4.1l1.4 1.4M12.5 12.5l1.4 1.4M13.9 4.1l-1.4 1.4M5.5 12.5l-1.4 1.4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <span>Caustics</span>
            </button>
            <button type="button" className="s404-tile active" data-key="seaLife">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <path
                  d="M2.5 9c2.2-3.4 6.5-3.4 9.2 0-2.7 3.4-7 3.4-9.2 0Z"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <path d="M11.7 9l3.8-2.6v5.2L11.7 9Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="6.2" cy="8.5" r="0.8" fill="currentColor" />
              </svg>
              <span>Sea Life</span>
            </button>
            <button type="button" className="s404-tile active" data-key="bubbles">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <circle cx="7" cy="11.5" r="3.2" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="12.6" cy="6.2" r="2.2" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="12.8" cy="13.2" r="1.2" fill="currentColor" />
              </svg>
              <span>Bubbles</span>
            </button>
            <button type="button" className="s404-tile active" data-key="glassFx">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <rect x="3" y="3" width="12" height="12" rx="3.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M6 7l2.5-2M6 11l5-5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
              </svg>
              <span>Glass FX</span>
            </button>
            <button type="button" className="s404-tile" data-key="slowMo">
              <svg viewBox="0 0 18 18" width="15" height="15" fill="none" aria-hidden>
                <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.5" />
                <path d="M9 5.8V9l2.4 1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <span>Slow Mo</span>
            </button>
          </div>

          <div className="s404-sliders">
            <label className="s404-slider-row">
              <span className="s404-slider-label">
                <span>Water level</span>
                <span className="s404-slider-val" id="s404-slider-level-val">
                  48%
                </span>
              </span>
              <input type="range" id="s404-slider-level" min="28" max="66" defaultValue="48" />
            </label>
            <label className="s404-slider-row">
              <span className="s404-slider-label">
                <span>Wave energy</span>
                <span className="s404-slider-val" id="s404-slider-wave-val">
                  1.0×
                </span>
              </span>
              <input type="range" id="s404-slider-wave" min="0" max="250" defaultValue="100" />
            </label>
            <label className="s404-slider-row">
              <span className="s404-slider-label">
                <span>Buoyancy</span>
                <span className="s404-slider-val" id="s404-slider-buoy-val">
                  1.0×
                </span>
              </span>
              <input type="range" id="s404-slider-buoy" min="45" max="175" defaultValue="100" />
            </label>
            <label className="s404-slider-row">
              <span className="s404-slider-label">
                <span>Water clarity</span>
                <span className="s404-slider-val" id="s404-slider-clarity-val">
                  72%
                </span>
              </span>
              <input type="range" id="s404-slider-clarity" min="35" max="95" defaultValue="72" />
            </label>
          </div>

          <div className="s404-actions">
            <button type="button" className="s404-btn s404-btn-shake primary">
              Shake Tank
            </button>
            <button type="button" className="s404-btn s404-btn-drop">
              Drop
            </button>
            <button type="button" className="s404-btn s404-btn-reset">
              Reset
            </button>
          </div>
          <p className="s404-panel-hint">Drag objects, swipe water, or shake your browser window.</p>
        </div>
      </aside>

      <div className="s404-toast" role="status" aria-live="polite" />
    </div>
  );
}
