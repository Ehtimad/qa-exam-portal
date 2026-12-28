"use client";

import { useState, type ReactNode } from "react";

export type BreakdownStatus = "correct" | "partial" | "wrong" | "unanswered";
type Filter = BreakdownStatus | "all";

const CHIPS: { key: BreakdownStatus; label: string; cls: string; ring: string }[] = [
  { key: "correct", label: "✓ Düzgün", cls: "bg-green-100 text-green-700", ring: "ring-green-500" },
  { key: "partial", label: "◐ Qismən", cls: "bg-amber-100 text-amber-700", ring: "ring-amber-500" },
  { key: "wrong", label: "✗ Səhv", cls: "bg-red-100 text-red-600", ring: "ring-red-500" },
  { key: "unanswered", label: "— Cavablandırılmayıb", cls: "bg-gray-100 text-gray-600", ring: "ring-gray-400" },
];

/**
 * The counters above an attempt's questions, as filter buttons: a click shows only the
 * questions of that status (their numbers stay as in the exam), a second click shows all.
 * The cards are rendered on the server and carry data-status.
 */
export default function BreakdownFilter({ counts, total, children }: {
  counts: Record<BreakdownStatus, number>; total: number; children: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = filter === "all" ? total : counts[filter];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {CHIPS.filter((c) => c.key !== "partial" || counts.partial > 0).map((c) => {
          const on = filter === c.key;
          return (
            <button key={c.key} type="button" aria-pressed={on}
              onClick={() => setFilter(on ? "all" : c.key)}
              className={`px-3 py-1 rounded-full font-medium transition hover:brightness-95 ${c.cls} ${on ? `ring-2 ${c.ring}` : ""}`}>
              {c.label}: {counts[c.key]}
            </button>
          );
        })}
        {filter === "all"
          ? <span className="px-3 py-1 text-gray-500">cəmi {total} sual</span>
          : <button type="button" onClick={() => setFilter("all")} className="px-3 py-1 text-blue-600 hover:underline">
              Hamısını göstər ({total})
            </button>}
      </div>
      <div data-filter={filter} className="breakdown-list space-y-4">
        {children}
        {shown === 0 && <p className="card text-sm text-gray-500">Bu növdə sual yoxdur.</p>}
      </div>
    </div>
  );
}
