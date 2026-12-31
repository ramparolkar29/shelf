import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions/auth";
import ThemeToggle from "@/components/theme-toggle";

/**
 * Deliberately reads no cookies: the shell has to prerender, and proxy.ts keeps
 * signed-out users out of /app before this ever renders.
 */
export default function ShellLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/app" className="flex items-baseline gap-3">
            <span className="mono text-[13px] tracking-[0.3em] text-ink uppercase">shelf</span>
            <span className="mono text-[10px] uppercase tracking-[0.18em] text-muted">
              your documents
            </span>
          </Link>
          <div className="flex items-center gap-5">
            <ThemeToggle />
            <form action={signOut}>
              <button
                type="submit"
                className="mono text-[11px] uppercase tracking-[0.2em] text-muted transition-colors hover:text-cobalt-soft"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
