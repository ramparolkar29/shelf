"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "shelf-theme";

/*
 * Server and client both render "dark mode" first; the real state is read in
 * an effect so SSR never guesses the theme (and hydration never mismatches).
 */
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Private mode may deny storage — the class still flips for this page.
    }
    setDark(next);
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
