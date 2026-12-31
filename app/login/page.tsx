import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import AuthOptions from "@/components/auth-options";
import SetupNotice from "@/components/setup-notice";
import ThemeToggle from "@/components/theme-toggle";
import { safeNext } from "@/lib/url";

export const metadata: Metadata = {
  title: "Log in — shelf",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-6 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background:radial-gradient(60%_45%_at_18%_20%,rgba(5,48,199,0.09),transparent_70%)]"
      />

      <Link
        href="/"
        className="mono absolute top-8 left-6 text-[11px] uppercase tracking-[0.22em] text-muted transition-colors hover:text-ink"
      >
        ← shelf
      </Link>

      <div className="absolute top-8 right-6">
        <ThemeToggle />
      </div>

      <div className="rise grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <p className="mono text-[11px] uppercase tracking-[0.22em] text-cobalt">Step 01 / 04</p>
          <h1 className="mt-5 text-4xl leading-[1.06] tracking-tight sm:text-5xl">
            One click with Google, or step in as a guest.
          </h1>
          <p className="mt-6 max-w-md leading-relaxed text-ink-2">
            Documents, chunks and chats are stored per account and never shared. Nothing leaves your
            own Supabase project except the text sent to the embedding and answer models.
          </p>
        </div>

        <div className="glass rounded-3xl p-7">
          <Suspense fallback={<div className="min-h-[190px]" aria-hidden />}>
            <LoginPanel searchParams={searchParams} />
          </Suspense>
        </div>
      </div>

      <SetupNotice className="mt-12 max-w-xl" />
    </main>
  );
}

async function LoginPanel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const failed = typeof params.error === "string" && params.error.length > 0;

  return (
    <>
      {failed ? (
        <p className="mb-6 rounded-xl border border-cobalt/40 bg-cobalt/10 px-4 py-3 text-sm leading-relaxed text-cobalt-soft">
          That sign-in didn&apos;t complete. Try again below.
        </p>
      ) : null}
      <AuthOptions next={safeNext(params.next)} />
    </>
  );
}
