"use client";

import { useActionState } from "react";
import { sendSignInCode, type AuthState } from "@/app/actions/auth";

const IDLE: AuthState = {};

export default function AuthForm({ next = "/app" }: { next?: string }) {
  const [state, action, pending] = useActionState(sendSignInCode, IDLE);

  if (state.sent) {
    return (
      <div className="rise">
        <p className="mono text-[11px] uppercase tracking-[0.22em] text-good">Code sent</p>
        <h2 className="mt-4 text-2xl leading-tight">Check your inbox.</h2>
        <p className="mt-3 leading-relaxed text-cream-2">
          A sign-in link is on its way. Open it on this device — the session is created the moment
          the link is followed.
        </p>
        <p className="mt-5 text-sm text-muted">
          Nothing arrived? Look in spam, then ask for another code. Sending is rate limited, so a
          second request may need a minute.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className="mono text-[11px] uppercase tracking-[0.22em] text-muted">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          autoFocus
          placeholder="you@somewhere.test"
          className="mt-2 w-full rounded-xl border border-line bg-ink-2 px-4 py-3 text-cream outline-none transition-colors placeholder:text-muted/70 focus:border-clay"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded-xl bg-clay px-5 py-3 font-medium text-stage transition-colors hover:bg-clay-soft disabled:cursor-wait disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send sign-in code"}
      </button>

      {state.error ? (
        <p role="alert" className="text-sm leading-relaxed text-clay-soft">
          {state.error}
        </p>
      ) : (
        <p className="text-sm leading-relaxed text-muted">
          No password to remember. One email, one link, and you are in.
        </p>
      )}
    </form>
  );
}
