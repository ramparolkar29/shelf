import { missingConfig } from "@/lib/env";

/**
 * Fail closed and say what is missing. A deployment without keys shows this
 * instead of a broken form, and never pretends an upload or an answer worked.
 */
export default function SetupNotice({ className = "" }: { className?: string }) {
  const missing = missingConfig();
  if (missing.length === 0) return null;

  return (
    <section
      className={`glass rounded-2xl px-6 py-5 ${className}`}
      role="status"
      aria-live="polite"
    >
      <p className="mono text-[11px] uppercase tracking-[0.22em] text-clay">Setup incomplete</p>
      <p className="mt-3 max-w-xl leading-relaxed text-cream-2">
        shelf is running without its backend, so uploading and asking are blocked. Add these to
        <span className="mono text-cream"> .env.local </span>
        and restart the server:
      </p>
      <ul className="mt-4 space-y-1.5">
        {missing.map((name) => (
          <li key={name} className="mono text-sm text-cream">
            {name}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-relaxed text-muted">
        Values are never printed anywhere in the app. If the tables are missing too, run
        <span className="mono text-cream"> supabase/schema.sql </span>
        in the Supabase SQL editor.
      </p>
    </section>
  );
}
