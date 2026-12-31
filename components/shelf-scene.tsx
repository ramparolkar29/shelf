"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  cameraDepth,
  cardFace,
  layoutCards,
  wrapLines,
} from "@/lib/three/cards";

export type SceneDocument = {
  id: string;
  title: string;
  kind: string;
  pageCount: number;
  chunkCount: number;
};

const PAPER = 0xedece6;
const DARK_PAPER = 0x161410;
const MARIGOLD = 0xf09713;

/** Draws one document card onto a canvas that becomes the plane's texture. */
function paintCard(doc: SceneDocument): HTMLCanvasElement {
  const width = 512;
  const height = 320;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const face = cardFace(doc);
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  ctx.fillStyle = "#fbfaf5";
  round(0, 0, width, height, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(30, 28, 23, 0.14)";
  ctx.lineWidth = 2;
  round(1, 1, width - 2, height - 2, 28);
  ctx.stroke();

  ctx.fillStyle = "#6f6a5b";
  ctx.font = "500 20px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText(face.kind.toUpperCase(), 40, 66);

  ctx.fillStyle = "#1e1c17";
  ctx.font = "600 34px 'Space Grotesk', system-ui, sans-serif";
  wrapLines(face.title, 24, 2).forEach((line, i) => {
    ctx.fillText(line, 40, 138 + i * 44);
  });

  ctx.fillStyle = "#5f5a4c";
  ctx.font = "400 22px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText(face.meta, 40, 238);

  ctx.fillStyle = "#0530c7";
  round(40, height - 62, 96, 10, 5);
  ctx.fill();

  return canvas;
}

export default function ShelfScene({
  documents,
  selectedId = null,
  onSelect,
}: {
  documents: SceneDocument[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Rebuild only when the shelf content really changes, not on parent re-renders.
  const signature = useMemo(
    () => documents.map((d) => `${d.id}:${d.title}:${d.chunkCount}`).join("|"),
    [documents],
  );

  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef(selectedId);
  useEffect(() => {
    onSelectRef.current = onSelect;
    selectedRef.current = selectedId;
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      renderer = null;
    }

    if (!renderer) {
      const timer = window.setTimeout(() => setWebglFailed(true), 0);
      return () => window.clearTimeout(timer);
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const disposables: { dispose(): void }[] = [];

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute("aria-hidden", "true");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.Fog(PAPER, 9, 26);
    scene.fog = fog;

    // The renderer is transparent, so the page's grid shows through — only the
    // fog needs to follow the theme when the toggle flips the document class.
    const syncFogTheme = () => {
      fog.color.set(
        document.documentElement.classList.contains("dark") ? DARK_PAPER : PAPER,
      );
    };
    syncFogTheme();
    const themeObserver = new MutationObserver(syncFogTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 100);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const warm = new THREE.PointLight(MARIGOLD, 30, 26, 2);
    warm.position.set(-4.5, 3.5, 5);
    scene.add(warm);
    const fill = new THREE.PointLight(0xfff6e6, 22, 30, 2);
    fill.position.set(5, 2, 6.5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xa9b6ff, 0.45);
    rim.position.set(0, 6, -6);
    scene.add(rim);

    const positions = layoutCards(documents.length);
    const cards: { mesh: THREE.Mesh; base: THREE.Vector3; id: string; map: THREE.CanvasTexture }[] =
      [];

    for (let i = 0; i < documents.length; i += 1) {
      const doc = documents[i];
      const map = new THREE.CanvasTexture(paintCard(doc));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const geometry = new THREE.PlaneGeometry(CARD_WIDTH, CARD_HEIGHT);
      const material = new THREE.MeshStandardMaterial({
        map,
        transparent: true,
        roughness: 0.9,
        metalness: 0,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: 0.62,
      });
      const mesh = new THREE.Mesh(geometry, material);
      const base = new THREE.Vector3(positions[i].x, positions[i].y, positions[i].z);
      mesh.position.copy(base);
      scene.add(mesh);
      cards.push({ mesh, base, id: doc.id, map });
      disposables.push(geometry, material, map);
    }

    const fit = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const depth = cameraDepth(documents.length, camera.aspect);
      camera.position.set(0, 0, depth);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(host);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-2, -2);
    let hovered: string | null = null;
    const startedAt = performance.now();
    const seconds = () => (performance.now() - startedAt) / 1000;

    const pick = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(cards.map((c) => c.mesh))[0];
      return hit ? cards.find((c) => c.mesh === hit.object)?.id ?? null : null;
    };

    const render = (time: number) => {
      const selected = selectedRef.current;
      for (let i = 0; i < cards.length; i += 1) {
        const card = cards[i];
        const target =
          card.id === selected ? 1.12 : card.id === hovered ? 1.06 : 1;
        card.mesh.scale.setScalar(THREE.MathUtils.lerp(card.mesh.scale.x, target, 0.18));
        card.mesh.position.z = THREE.MathUtils.lerp(
          card.mesh.position.z,
          card.id === selected ? 0.6 : 0,
          0.18,
        );
        if (!reduceMotion) {
          card.mesh.position.y = card.base.y + Math.sin(time * 0.8 + i * 0.7) * 0.024;
        }
      }
      if (!reduceMotion) {
        camera.position.x = Math.sin(time * 0.12) * 0.35;
        camera.position.y = Math.cos(time * 0.09) * 0.18;
        camera.lookAt(0, 0, 0);
      }
      renderer.render(scene, camera);
    };

    const onMove = (event: PointerEvent) => {
      hovered = pick(event);
      renderer.domElement.style.cursor = hovered ? "pointer" : "default";
      if (reduceMotion) render(seconds());
    };

    const onClick = (event: PointerEvent) => {
      const id = pick(event);
      if (id) onSelectRef.current?.(id);
    };

    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("click", onClick);

    if (reduceMotion) {
      render(0);
    } else {
      renderer.setAnimationLoop(() => render(seconds()));
    }

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      themeObserver.disconnect();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("click", onClick);
      for (const item of disposables) item.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
    // documents is keyed by `signature` so a re-render with the same shelf does not rebuild the GPU state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (webglFailed) {
    return (
      <p className="mono rounded-2xl border border-line px-6 py-8 text-center text-[11px] uppercase leading-relaxed tracking-[0.18em] text-muted">
        This browser cannot start WebGL, so the shelf shows as the list below instead.
      </p>
    );
  }

  return <div ref={hostRef} aria-hidden className="h-[62vh] min-h-[420px] w-full" data-scene-host />;
}
