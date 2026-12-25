"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

// Cloudflare Turnstile widget. Renders nothing while the site key is not set.
const SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT; s.async = true; s.defer = true;
    s.onload = () => resolve(); s.onerror = () => { loading = null; reject(new Error("captcha script")); };
    document.head.appendChild(s);
  });
  return loading;
}

export const captchaOn = !!SITE_KEY;

export type CaptchaHandle = { reset: () => void };

/** onToken gets the answer ("" when it expires or is reset): send it with the form. */
const Captcha = forwardRef<CaptchaHandle, { onToken: (t: string) => void }>(function Captcha({ onToken }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const cb = useRef(onToken);
  cb.current = onToken;

  useImperativeHandle(ref, () => ({
    reset: () => { cb.current(""); if (id.current) window.turnstile?.reset(id.current); },
  }));

  useEffect(() => {
    if (!SITE_KEY) return;
    let alive = true;
    loadScript().then(() => {
      if (!alive || !box.current || !window.turnstile) return;
      id.current = window.turnstile.render(box.current, {
        sitekey: SITE_KEY,
        language: "az",
        callback: (t: string) => cb.current(t),
        "expired-callback": () => cb.current(""),
        "error-callback": () => cb.current(""),
      });
    }).catch(() => {});
    return () => { alive = false; if (id.current) window.turnstile?.remove(id.current); id.current = null; };
  }, []);

  if (!SITE_KEY) return null;
  return <div ref={box} className="flex justify-center min-h-[65px]" />;
});

export default Captcha;
