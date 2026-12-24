"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Re-reads the page's server data while it is open, so changes made by others
 * (a new exam, a new result, a new student) show up without a manual reload.
 * Runs when the tab comes back into view and every `seconds` while it is visible.
 * Client state (open forms, typed text) is kept.
 */
export default function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.hidden) return;
      // don't pull the page from under someone typing in a form or a dialog
      const el = document.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      last = Date.now();
      router.refresh();
    };
    const t = setInterval(refresh, seconds * 1000);
    const onVisible = () => { if (!document.hidden && Date.now() - last > 5000) refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router, seconds]);
  return null;
}
