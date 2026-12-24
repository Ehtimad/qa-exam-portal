"use client";

import { useEffect, useRef, useState } from "react";

export interface MultiOption { value: string; label: string; note?: string }

/** A dropdown with checkboxes and a search box; the chosen values show as chips. */
export default function MultiSelect({ options, value, onChange, placeholder = "Seçin…" }: {
  options: MultiOption[]; value: string[]; onChange: (v: string[]) => void; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = options.filter((o) => value.includes(o.value));

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[38px] border border-gray-300 rounded-lg px-2 py-1.5 text-sm text-left flex items-center gap-1.5 flex-wrap bg-white">
        {chosen.length === 0 && <span className="text-gray-400 px-1">{placeholder}</span>}
        {chosen.map((o) => (
          <span key={o.value} className="inline-flex items-center gap-1 bg-blue-50 text-blue-800 rounded-md px-2 py-0.5 text-xs">
            {o.label}
            <span role="button" aria-label={`${o.label} çıxar`} className="text-blue-500 hover:text-blue-800"
              onClick={(e) => { e.stopPropagation(); toggle(o.value); }}>×</span>
          </span>
        ))}
        <span className="ml-auto text-gray-400 pl-1">▾</span>
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg">
          {options.length > 6 && (
            <div className="p-2 border-b border-gray-100">
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Axtar…"
                className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm" />
            </div>
          )}
          <ul className="max-h-56 overflow-y-auto py-1">
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-gray-400">Tapılmadı</li>}
            {shown.map((o) => (
              <li key={o.value}>
                <label className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer">
                  <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
                  <span className="flex-1">{o.label}</span>
                  {o.note && <span className="text-xs text-gray-400">{o.note}</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
