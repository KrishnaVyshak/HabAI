export default function Home() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center px-8 py-24">
      <div className="max-w-xl space-y-6">
        <p className="text-sm uppercase tracking-[0.2em] text-foreground/60">HabAI</p>
        <h1 className="text-4xl font-semibold tracking-tight">
          From floor plan to a walkable, naturally lit 3D home.
        </h1>
        <p className="text-lg leading-8 text-foreground/70">
          HabAI is in early development. The monorepo scaffold is in place; the plan schema, 3D
          engine and AI extraction are not built yet. Progress is tracked in{" "}
          <code className="font-mono text-[0.9em]">docs/STATUS.md</code>.
        </p>
      </div>
    </main>
  );
}
