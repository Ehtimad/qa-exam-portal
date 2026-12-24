"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Section tabs of the admin panel; the current section is highlighted. */
export default function AdminTabs({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const isActive = (href: string) => href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/");
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-2 -mx-1 px-1 [scrollbar-width:thin]">
      {links.map((l) => (
        <Link key={l.href} href={l.href}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
            isActive(l.href) ? "bg-blue-50 text-blue-700" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}>
          {l.label}
        </Link>
      ))}
    </div>
  );
}
