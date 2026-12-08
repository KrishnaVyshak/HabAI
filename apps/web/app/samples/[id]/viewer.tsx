"use client";

import { useEffect, useRef, useState } from "react";
import type { HabEngine, ViewPreset } from "@habai/engine";
import type { HabPlan, RoomType } from "@habai/schema";

interface RoomRow {
  key: string;
  label: string;
  type: RoomType;
  area: number;
}

type Status =
  { state: "loading" } | { state: "ready"; rooms: RoomRow[] } | { state: "error"; message: string };

const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: "iso", label: "Iso" },
  { id: "top", label: "Top" },
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
];

/**
 * Client wrapper around the framework-agnostic engine. The engine module is
 * loaded lazily so three.js stays out of the initial route bundle.
 */
export function Viewer({ plan }: { plan: HabPlan }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<HabEngine | null>(null);
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let engine: HabEngine | undefined;
    import("@habai/engine")
      .then(({ HabEngine }) => {
        if (cancelled) return;
        engine = new HabEngine(canvas);
        engineRef.current = engine;
        const model = engine.load(plan);
        // List rooms in plan order; unlabelled enclosed areas go last.
        const order = new Map(
          plan.storeys.flatMap((s) => s.rooms.map((r, i) => [r.id, i] as const)),
        );
        const rank = (id: string | undefined) =>
          id === undefined ? Infinity : (order.get(id) ?? Infinity);
        const rooms = model.storeys.flatMap((s) =>
          [...s.layout.rooms]
            .sort((a, b) => rank(a.roomId) - rank(b.roomId))
            .map((r, i) => ({
              key: r.roomId ?? `${s.storeyId}-face-${i}`,
              label: r.label || "Unlabelled",
              type: r.type,
              area: r.area,
            })),
        );
        setStatus({ state: "ready", rooms });
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setStatus({ state: "error", message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
      engine?.dispose();
      engineRef.current = null;
    };
  }, [plan]);

  const total = status.state === "ready" ? status.rooms.reduce((s, r) => s + r.area, 0) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="relative min-h-[50vh] flex-1">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none outline-none"
          aria-label={`3D view of ${plan.meta.title ?? "the plan"}. Drag to orbit, scroll to zoom.`}
          data-testid="viewport"
          data-ready={status.state === "ready"}
        />
        <div
          role="toolbar"
          aria-label="Camera views"
          className="absolute left-4 top-4 flex gap-1 rounded-lg bg-background/85 p-1 shadow-sm backdrop-blur"
        >
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => engineRef.current?.setView(v.id)}
              disabled={status.state !== "ready"}
              className="rounded-md px-3 py-1.5 text-sm hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-foreground disabled:opacity-40"
            >
              {v.label}
            </button>
          ))}
        </div>
        {status.state === "loading" && (
          <p className="absolute inset-0 grid place-items-center text-sm text-foreground/60">
            Building the house…
          </p>
        )}
        {status.state === "error" && (
          <p
            role="alert"
            className="absolute inset-0 grid place-items-center p-6 text-sm text-red-600"
          >
            Could not start the 3D view: {status.message}
          </p>
        )}
      </div>
      <aside className="w-full shrink-0 overflow-y-auto border-t border-foreground/10 p-5 md:w-72 md:border-l md:border-t-0">
        <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-foreground/60">
          Rooms
        </h2>
        {status.state === "ready" && (
          <>
            <ul className="mt-3 divide-y divide-foreground/10 text-sm">
              {status.rooms.map((r) => (
                <li key={r.key} className="flex justify-between py-2">
                  <span>
                    {r.label} <span className="text-foreground/50">· {r.type}</span>
                  </span>
                  <span className="tabular-nums">{r.area.toFixed(1)} m²</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between border-t border-foreground/20 pt-2 text-sm font-medium">
              <span>Net floor area</span>
              <span className="tabular-nums">{total.toFixed(1)} m²</span>
            </p>
          </>
        )}
        <p className="mt-6 text-xs leading-5 text-foreground/50">
          Hand-authored sample, built in your browser from its HabPlan JSON. No AI is involved on
          this page.
        </p>
      </aside>
    </div>
  );
}
