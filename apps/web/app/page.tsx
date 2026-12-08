import Link from "next/link";
import { SAMPLES } from "@habai/samples";

export default function Home() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center px-8 py-24">
      <div className="max-w-xl space-y-6">
        <p className="text-sm uppercase tracking-[0.2em] text-foreground/60">HabAI</p>
        <h1 className="text-4xl font-semibold tracking-tight">
          From floor plan to a walkable, naturally lit 3D home.
        </h1>
        <p className="text-lg leading-8 text-foreground/70">
          HabAI is in early development. The plan schema and the 3D engine work on hand-authored
          sample plans; AI extraction from images is not built yet. Progress is tracked in{" "}
          <code className="font-mono text-[0.9em]">docs/STATUS.md</code>.
        </p>
        <section aria-labelledby="samples-heading" className="space-y-3 pt-4">
          <h2
            id="samples-heading"
            className="text-sm font-semibold uppercase tracking-[0.15em] text-foreground/60"
          >
            Sample plans
          </h2>
          <ul className="divide-y divide-foreground/10 border-y border-foreground/10">
            {SAMPLES.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/samples/${s.id}`}
                  className="flex flex-col py-3 hover:bg-foreground/[0.03] focus-visible:outline-2 focus-visible:outline-foreground"
                >
                  <span className="font-medium">{s.title}</span>
                  <span className="text-sm text-foreground/60">{s.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
