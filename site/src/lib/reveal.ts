"use client";

import { flushSync } from "react-dom";

/**
 * Click path reveal: the new view grows out of the point you clicked, as a
 * circle, using the View Transitions API. Browsers without it, and visitors
 * who prefer reduced motion, get the plain switch.
 *
 * Links that load another page (home <-> playground) get the same reveal
 * through a cross-document view transition; see REVEAL_BOOT in layout.tsx.
 */

type From = { clientX?: number; clientY?: number; currentTarget?: EventTarget | null } | undefined;

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

function origin(e: From): [number, number] {
  if (e && (e.clientX || e.clientY)) return [e.clientX ?? 0, e.clientY ?? 0];
  // Keyboard activation reports 0,0: grow from the control instead.
  const el = e?.currentTarget as Element | null | undefined;
  if (el && typeof el.getBoundingClientRect === "function") {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }
  return [innerWidth / 2, innerHeight / 2];
}

function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function reveal(update: () => void, from?: From): void {
  const doc = document as VTDocument;
  if (!doc.startViewTransition || reducedMotion()) {
    update();
    return;
  }
  const [x, y] = origin(from);
  const root = document.documentElement;
  root.style.setProperty("--rx", x + "px");
  root.style.setProperty("--ry", y + "px");
  root.style.setProperty("--rr", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
  root.dataset.reveal = "in-page";
  const t = doc.startViewTransition(() => flushSync(update));
  t.finished.finally(() => {
    delete root.dataset.reveal;
  });
}
