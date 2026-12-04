import type { Metadata, Viewport } from "next";
import React from "react";
import "@fontsource-variable/newsreader/index.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/figtree/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./globals.css";
import "./decision.css";
import "./playground.css";
import "./preview.css";
import "./glass.css";

export const metadata: Metadata = {
  title: "Sunborn: semantic caching for LLM APIs",
  description:
    "Sunborn is a Rust gateway that answers repeated and reworded LLM prompts from cache, and refuses reuse when a small change in wording changes the meaning. Try it in the playground.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
};

// Marks the document as scripted before first paint, so scroll reveals never
// hide content for visitors without JavaScript.
const JS_FLAG = "document.documentElement.classList.add('js')";

// Click path reveal between pages: remember where a link to another page was
// clicked, then grow the new page out of that point as it is revealed. Only
// browsers with cross-document view transitions run it; others just navigate.
const REVEAL_BOOT = `(function(){
  var K = "sb-reveal";
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || a.target || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.origin !== location.origin || a.pathname === location.pathname) return;
    var x = e.clientX, y = e.clientY;
    if (!x && !y) { var r = a.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    try { sessionStorage.setItem(K, JSON.stringify([x / innerWidth, y / innerHeight])); } catch (_) {}
  }, true);
  addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    var p = null;
    try { p = JSON.parse(sessionStorage.getItem(K)); sessionStorage.removeItem(K); } catch (_) {}
    if (!p) { e.viewTransition.skipTransition(); return; }
    var w = innerWidth, h = innerHeight, x = p[0] * w, y = p[1] * h, s = document.documentElement.style;
    s.setProperty("--rx", x + "px");
    s.setProperty("--ry", y + "px");
    s.setProperty("--rr", Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + "px");
  });
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: JS_FLAG }} />
        <script dangerouslySetInnerHTML={{ __html: REVEAL_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
