"use client";

import { useState, type ReactNode } from "react";

/**
 * One set of nav links for every screen: a row from md up, a ☰ drop-down below md.
 * Children are rendered once, so badge/notification subscriptions are not doubled.
 */
export default function NavMenu({ children, always, align = "end" }: { children: ReactNode; always?: ReactNode; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`flex items-center gap-3 ${align === "start" ? "md:flex-1 md:min-w-0" : ""}`}>
      <div className="flex items-center gap-1 md:gap-3 md:order-2">
        {always}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Menyu" aria-expanded={open}
          className="md:hidden p-2 rounded-lg hover:bg-gray-100 text-gray-700 text-xl leading-none">
          {open ? "✕" : "☰"}
        </button>
      </div>
      <div onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}
        className={`${open ? "flex" : "hidden"} md:flex flex-col md:flex-row md:items-center gap-3 md:gap-x-4 md:gap-y-2 md:flex-wrap ${align === "start" ? "md:justify-start md:flex-1" : "md:justify-end"} max-h-[80vh] overflow-y-auto md:max-h-none md:overflow-visible
          absolute md:static left-0 right-0 top-full z-40 bg-white md:bg-transparent border-b md:border-0 border-gray-200
          shadow-lg md:shadow-none px-4 py-3 md:p-0 md:order-1`}>
        {children}
      </div>
    </div>
  );
}
