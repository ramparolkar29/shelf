"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "shelf-theme";
const CHANGE_EVENT = "shelf-theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const getSnapshot = () => document.documentElement.classList.contains("dark");
const getServerSnapshot = () => false;

/*
 * The html element owns the theme class, so the store reads it directly rather
 * than mirroring it into state — SSR renders one label, the client corrects it.
 */
export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Private mode may deny storage — the class still flips for this page.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      className="mono text-[11px] uppercase tracking-[0.2em] text-muted transition-colors hover:text-cobalt-soft"
    >
      {dark ? "light mode" : "dark mode"}
    </button>
  );
}
