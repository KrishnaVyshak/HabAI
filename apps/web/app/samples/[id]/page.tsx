import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadSample, SAMPLES } from "@habai/samples";
import { Viewer } from "./viewer";

/** Every bundled sample is prerendered at build time. */
export function generateStaticParams() {
  return SAMPLES.map((s) => ({ id: s.id }));
}

export async function generateMetadata(props: PageProps<"/samples/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const sample = SAMPLES.find((s) => s.id === id);
  return { title: sample ? `${sample.title} · HabAI` : "HabAI" };
}

export default async function SamplePage(props: PageProps<"/samples/[id]">) {
  const { id } = await props.params;
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) notFound();
  // Hand-authored ground truth: parsed and validated on the server, no AI involved.
  const plan = loadSample(id);

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-foreground/10 px-5 py-3">
        <Link href="/" className="text-sm font-semibold uppercase tracking-[0.2em]">
          HabAI
        </Link>
        <nav aria-label="Sample plans" className="flex gap-1">
          {SAMPLES.map((s) => (
            <Link
              key={s.id}
              href={`/samples/${s.id}`}
              aria-current={s.id === id ? "page" : undefined}
              className="rounded-md px-3 py-1.5 text-sm text-foreground/70 hover:bg-foreground/5 aria-[current=page]:bg-foreground aria-[current=page]:text-background"
            >
              {s.title}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-foreground/60">{sample.description}</p>
      </header>
      <Viewer key={id} plan={plan} />
    </main>
  );
}
