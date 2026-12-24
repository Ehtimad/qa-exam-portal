"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export interface TabLink { href: string; label: string }
export interface TabGroup { label: string; links: TabLink[] }

/**
 * Section menu of the admin panel. Related sections sit under one menu; a menu
 * with a single section left (by role) shows as a plain link. The current
 * section and its menu are highlighted.
 */
export default function AdminTabs({ groups }: { groups: TabGroup[] }) {
  const path = usePathname();
  const [open, setOpen] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const isActive = (href: string) => href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/");

  useEffect(() => { setOpen(null); }, [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (bar.current && !bar.current.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const tab = (on: boolean) => `px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
    on ? "bg-blue-50 text-blue-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`;

  return (
    <div ref={bar} className="flex flex-wrap items-center gap-1 pb-2">
      {groups.filter((g) => g.links.length > 0).map((g) => {
        if (g.links.length === 1) {
          const l = g.links[0];
          return <Link key={l.href} href={l.href} className={tab(isActive(l.href))}>{l.label}</Link>;
        }
        const on = g.links.some((l) => isActive(l.href));
        const current = g.links.find((l) => isActive(l.href));
        return (
          <div key={g.label} className="relative">
            <button type="button" aria-haspopup="menu" aria-expanded={open === g.label}
              onClick={() => setOpen(open === g.label ? null : g.label)}
              className={`${tab(on)} inline-flex items-center gap-1`}>
              {g.label}
              {current && <span className="text-blue-500 font-normal">· {current.label}</span>}
              <svg className={`w-3.5 h-3.5 transition-transform ${open === g.label ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
              </svg>
            </button>
            {open === g.label && (
              <div role="menu" className="absolute left-0 top-full mt-1 z-30 min-w-[11rem] bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                {g.links.map((l) => (
                  <Link key={l.href} href={l.href} role="menuitem"
                    className={`block px-3 py-2 text-sm whitespace-nowrap ${isActive(l.href) ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-50"}`}>
                    {l.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
