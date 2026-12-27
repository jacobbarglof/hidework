// Display preferences, remembered on this computer: Simple or All tools, text size (85% to 200%),
// whether that size follows the app window, colour theme (leather, light, high contrast) and
// whether the welcome opens at start.
//
// The size on screen is the text size times how the window compares with an ordinary laptop one.
// It is the CSS variable --ui-scale, applied with `zoom` to the chrome (app bar, ribbon, docks,
// status bar, window strips, navigation bars, menus and dialogs). The 3D and pattern canvases are
// not zoomed: they draw at the screen's own resolution.
//
// Layout rules ask how much room there is at that size, not how many pixels: <html data-room> holds
// "snug", "tight" and "narrow" as the window gets smaller, or "wide".

import { notify, setStatus } from "./store";

export type Mode = "simple" | "full";
export type Theme = "leather" | "light" | "contrast";

const KEY = "hidework.prefs";
export const SCALE_MIN = 0.85;
export const SCALE_MAX = 2;
/** New users start in Simple mode at 100% (14 px text, already scaled by Windows display settings). */
const NEW_USER = { mode: "simple" as Mode, size: 1, fit: true, theme: "leather" as Theme, welcome: true };
/** Bumped when a default changes enough that saved settings from older versions should be reset. */
const PREFS_VERSION = 2;

/** `size` is the text size the user picked; `scale` is what is on screen now, window included. */
export const prefs = { ...NEW_USER, scale: 1 };

/** The window that shows everything at 100%. */
const USUAL = { w: 1440, h: 852 };

/** How much bigger or smaller the interface gets for this window. Small windows shrink it only a
 * little, so words stay readable; the layout gives up room instead. */
function windowFactor(): number {
  const f = Math.min(window.innerWidth / USUAL.w, window.innerHeight / USUAL.h);
  return f < 1 ? Math.max(0.85, Math.sqrt(f)) : Math.min(2, f ** 0.85);
}

/** Work out the size on screen. Says whether it changed. */
function measure(): boolean {
  const s = Math.round(Math.min(3, prefs.size * (prefs.fit ? windowFactor() : 1)) * 100) / 100;
  const changed = s !== prefs.scale;
  prefs.scale = s;
  const root = document.documentElement;
  root.style.setProperty("--ui-scale", String(s));
  const room = window.innerWidth / s;
  root.dataset.room = room >= 1900 ? "wide" : [room < 1400 && "snug", room < 1100 && "tight", room < 900 && "narrow"].filter(Boolean).join(" ");
  // Large text in little room switches to more compact arrangements that keep everything on screen.
  root.dataset.big = String(s >= 1.45 && room < 1100);
  return changed;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ mode: prefs.mode, scale: prefs.size, fit: prefs.fit, theme: prefs.theme, welcome: prefs.welcome, v: PREFS_VERSION }));
  } catch {
    /* storage unavailable */
  }
}

function apply(): void {
  const root = document.documentElement;
  root.dataset.mode = prefs.mode;
  root.dataset.theme = prefs.theme;
  measure();
  // The canvases measure their boxes on resize.
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

export function initPrefs(): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<typeof prefs> & { v?: number };
      if (p.mode === "simple" || p.mode === "full") prefs.mode = p.mode;
      // Version 1 started everyone at 115%, which was far too big on scaled Windows displays.
      if ((p.v ?? 1) >= PREFS_VERSION && typeof p.scale === "number" && Number.isFinite(p.scale)) prefs.size = clampScale(p.scale);
      if (typeof p.fit === "boolean") prefs.fit = p.fit;
      if (p.theme === "leather" || p.theme === "light" || p.theme === "contrast") prefs.theme = p.theme;
      if (typeof p.welcome === "boolean") prefs.welcome = p.welcome;
    }
  } catch {
    /* storage unavailable or damaged: keep the defaults */
  }
  apply();
  // Before the other resize handlers, so they lay out at the new size.
  window.addEventListener("resize", () => { if (measure()) notify(); }, { capture: true });
}

export function simple(): boolean {
  return prefs.mode === "simple";
}

/** A viewport position (px) converted for the style of a popup that is itself zoomed. */
export function unzoom(px: number): number {
  return px / prefs.scale;
}

function clampScale(s: number): number {
  return Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, s)) * 20) / 20;
}

export function setMode(m: Mode): void {
  prefs.mode = m;
  save();
  apply();
  setStatus(m === "simple" ? "Simple tools. Click \"Show all tools\" for the full ribbon." : "All tools are showing. Click \"Simple tools\" for the short row of big buttons.");
}

export function setScale(s: number): void {
  prefs.size = clampScale(s);
  save();
  apply();
  notify();
  setStatus(`Text and buttons at ${Math.round(prefs.size * 100)}%. Ctrl and + makes them bigger, Ctrl and − smaller.`);
}

/** Whether text and buttons grow and shrink with the app window. */
export function setFit(on: boolean): void {
  prefs.fit = on;
  save();
  apply();
  notify();
  setStatus(on ? "Text and buttons follow the size of the window." : "Text and buttons stay the same size in any window.");
}

/** Whether "What would you like to make?" opens when Hidework starts. */
export function setWelcome(on: boolean): void {
  prefs.welcome = on;
  save();
}

export function setTheme(t: Theme): void {
  prefs.theme = t;
  save();
  apply();
  setStatus(t === "light" ? "Light colours." : t === "contrast" ? "High contrast colours." : "Leather colours.");
  notify();
}
