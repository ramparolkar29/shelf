import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/env";

const CARDS = [
  {
    kind: "pdf",
    title: "systems-lecture-7.pdf",
    meta: "34 pages · 61 chunks",
    style: { left: "0%", top: "4%", width: "54%", transform: "rotateY(24deg) rotateZ(-5deg)" },
    drift: "drift",
    delay: "0ms",
  },
  {
    kind: "md",
    title: "notes-on-indexing.md",
    meta: "12 chunks",
    style: { right: "0%", top: "0%", width: "42%", transform: "rotateY(-18deg) rotateZ(4deg)" },
    drift: "drift-slow",
    delay: "700ms",
  },
  {
    kind: "docx",
    title: "design-review.docx",
    meta: "8 pages · 19 chunks",
    style: { left: "6%", bottom: "12%", width: "42%", transform: "rotateY(16deg) rotateZ(3deg)" },
    drift: "drift-slow",
    delay: "1400ms",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Drop files in",
    body: "PDF, Markdown, plain text or DOCX. Each one lands in a workspace — a course, a project, a case file.",
  },
  {
    n: "02",
    title: "They become a shelf",
    body: "Text is cut into overlapping chunks, embedded into 768 numbers, and indexed with pgvector next to your rows.",
  },
  {
    n: "03",
    title: "Ask across all of them",
    body: "The question is embedded the same way, so the nearest passages from every file surface together.",
  },
  {
    n: "04",
    title: "Every claim points back",
    body: "Answers carry numbered markers. Tap one and the exact passage from the exact file opens. No marker, no answer.",
  },
];

export default function LandingPage() {
  const ready = isSupabaseConfigured();

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background:radial-gradient(55%_40%_at_78%_18%,rgba(224,97,62,0.20),transparent_70%),radial-gradient(45%_35%_at_12%_78%,rgba(247,242,232,0.07),transparent_70%)]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-8">
        <span className="mono text-[13px] tracking-[0.3em] text-cream uppercase">shelf</span>
        <Link
          href="/login"
          className="mono rounded-full border border-line px-4 py-2 text-[11px] tracking-[0.2em] text-cream-2 uppercase transition-colors hover:border-clay hover:text-cream"
        >
          Log in
        </Link>
      </header>

      <section className="relative z-10 mx-auto grid w-full max-w-6xl gap-16 px-6 pt-8 pb-24 lg:grid-cols-[1.05fr_1fr] lg:items-center">
        <div className="rise">
          <p className="mono text-[11px] uppercase tracking-[0.22em] text-clay">
            Chat with your own documents
          </p>
          <h1 className="mt-6 text-[clamp(2.6rem,6.4vw,4.6rem)] leading-[0.98] font-semibold tracking-tight">
            Everything you
            <br />
            have read,
            <span className="text-clay"> one </span>
            question away.
          </h1>
          <p className="mt-7 max-w-lg text-lg leading-relaxed text-cream-2">
            Put the papers on a shelf. Ask the shelf. Get an answer that names the file and the
            passage it came from — or an honest apology when nothing on it covers the question.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href={ready ? "/login" : "/login?next=/app"}
              className="rounded-xl bg-clay px-6 py-3.5 font-medium text-stage transition-colors hover:bg-clay-soft"
            >
              Open your shelf
            </Link>
            <a
              href="#how"
              className="mono text-[11px] uppercase tracking-[0.22em] text-muted transition-colors hover:text-cream"
            >
              How it works ↓
            </a>
          </div>

          <p className="mt-8 max-w-md text-sm leading-relaxed text-muted">
            Runs on your own Supabase project and your own model key. No account is shared, and no
            document leaves your infrastructure except as text sent to the embedding and answer
            APIs.
          </p>
        </div>

        {/* Standing shelf: 3D-rotated wrappers, drifting inner cards. */}
        <div
          className="relative mx-auto aspect-[5/4] w-full max-w-lg"
          style={{ perspective: "1200px", transformStyle: "preserve-3d" }}
        >
          <div
            aria-hidden
            className="absolute inset-x-0 top-[42%] h-px bg-gradient-to-r from-transparent via-cream/25 to-transparent"
          />
          <div
            aria-hidden
            className="absolute inset-x-[6%] bottom-[7%] h-px bg-gradient-to-r from-transparent via-cream/20 to-transparent"
          />
          {CARDS.map((card) => (
            <article key={card.title} className="glass absolute rounded-2xl p-5" style={card.style}>
              <div className={card.drift} style={{ animationDelay: card.delay }}>
                <p className="mono text-[10px] uppercase tracking-[0.18em] text-muted">
                  {card.kind}
                </p>
                <h2 className="mt-2 text-[15px] leading-snug break-words text-cream">
                  {card.title}
                </h2>
                <p className="mono mt-3 text-[11px] text-cream-2">{card.meta}</p>
                <span className="mt-4 block h-1 w-12 rounded-full bg-clay/70" />
              </div>
            </article>
          ))}

          <article
            className="glass absolute rounded-2xl p-5"
            style={{
              right: "0%",
              bottom: "4%",
              width: "46%",
              transform: "rotateY(-12deg) rotateZ(-2deg)",
            }}
          >
            <div className="drift" style={{ animationDelay: "2100ms" }}>
              <p className="mono text-[10px] uppercase tracking-[0.18em] text-good">answer</p>
              <p className="mt-2 text-[13px] leading-relaxed text-cream-2">
                Hot rows stay in memory so the fanout stays cheap
                <span className="mono mx-0.5 rounded bg-clay/20 px-1 text-[11px] text-clay-soft">
                  [1]
                </span>
                .
              </p>
            </div>
          </article>
        </div>
      </section>

      <section id="how" className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-28">
        <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <div key={step.n} className="bg-ink p-7">
              <p className="mono text-[11px] tracking-[0.22em] text-clay">{step.n}</p>
              <h3 className="mt-4 text-lg leading-tight">{step.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-cream-2">{step.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3">
          {[
            "pgvector · cosine distance",
            "768-dimension embeddings",
            "row-level security per account",
            "citations or nothing",
          ].map((fact) => (
            <p key={fact} className="mono text-[11px] uppercase tracking-[0.18em] text-muted">
              {fact}
            </p>
          ))}
        </div>
      </section>
    </main>
  );
}
