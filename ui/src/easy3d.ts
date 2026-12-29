// The 3D window in Simple mode: one big "See it in 3D" button until the piece has been made up, then
// three plain buttons, Put inside / Let go / Reset, instead of the simulation tools.

import { setTool3d } from "./actions";
import { h } from "./dom";
import { icon } from "./icons";
import { mannequinOpen, toggleMannequin } from "./mannequin";
import { openMenu, type MenuItem } from "./menus";
import { simple } from "./prefs";
import { notify, setStatus } from "./store";
import { invoke as openCommand } from "./tooldialog";
import { COMMANDS, runId } from "./commands";
import { OBJECT_PRESETS, letGo, putPreset, removeSceneItem, resetSim, setRunning, sim3d } from "./view3d";

function big(label: string, run: () => void): HTMLButtonElement {
  const b = h("button", { type: "button", class: "easy3d-cta" }, icon("see3d", 34), h("span", {}, h("strong", {}, label)));
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", run);
  return b;
}

function small(ico: string, label: string, title: string, on: boolean, run: () => void): HTMLButtonElement {
  const b = h("button", { type: "button", class: `easy3d-btn${on ? " on" : ""}`, title, "aria-pressed": String(on) }, icon(ico, 22), h("span", {}, label));
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", run);
  return b;
}

/** Things to put inside, and taking them out again. */
export function insideMenu(): MenuItem[] {
  const items: MenuItem[] = Object.entries(OBJECT_PRESETS).map(([k, o]) => ({
    label: o.name,
    swatch: `linear-gradient(${o.color},${o.color})`,
    help: `Put ${/^\d/.test(o.name) ? o.name : `the ${o.name.toLowerCase()}`} inside and check the fit.`,
    run: () => void putPreset(k).catch((e) => setStatus(String(e))),
  }));
  items.push("-", { label: "Another size…", icon: "resize", help: "Type a length, width and thickness.", run: () => openCommand(COMMANDS.find((c) => c.id === "putsize")!) });
  const objs = sim3d.status?.objects ?? [];
  if (objs.length) items.push("-", ...objs.map((o): MenuItem => ({ label: `Take out: ${o.name}`, icon: "close", run: () => void removeSceneItem(o.id) })));
  return items;
}

export function renderEasy3d(el: HTMLElement): void {
  const show = simple() && !sim3d.building;
  // A suspended assembly already has its shape on the first frame. Keep the
  // centre clear so Show both and Start over both reveal the actual pouch.
  const suspended = !!sim3d.info?.suspended;
  const fresh = !suspended && !sim3d.running && sim3d.frames === 0;
  const holding = !!sim3d.status?.holds?.length || !!sim3d.status?.pins.length;
  const sig = show ? `${fresh}|${holding}|${suspended}|${mannequinOpen()}` : "off";
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  el.classList.toggle("hidden", !show);
  if (!show) {
    el.replaceChildren();
    return;
  }
  if (fresh) {
    el.replaceChildren(
      big("View in 3D", () => runId("see3d")),
      small("mannequin", "Mannequin", "Fit clothing, armor and bag straps on a body.", mannequinOpen(), () => toggleMannequin()),
    );
    el.className = "easy3d cta";
    return;
  }
  el.className = "easy3d bar";
  el.replaceChildren(
    ...(suspended ? [] : [small("object", "Put inside", "Put something inside and check that it fits.", false, () => openMenu(el.querySelector(".easy3d-btn"), insideMenu(), { above: true, big: true }))]),
    ...(suspended ? [] : [small("mannequin", "Mannequin", "Fit clothing, armor and bag straps on a body.", mannequinOpen(), () => toggleMannequin())]),
    small("settle", "Let go", "Let go of the leather and see how it sits.", holding, () => {
      setTool3d("orbit", false);
      void letGo();
      setStatus("Settling…");
    }),
    small("reset", "Reset", "Return to the starting position.", false, () => {
      setTool3d("orbit", false);
      setRunning(false);
      void resetSim().then(() => {
        sim3d.frames = 0;
        setStatus("Back at the starting position.");
        notify();
      });
    }),
  );
}
