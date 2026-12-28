// The Shortcuts and commands dialog, generated from the command registry.

import { button, h } from "./dom";
import { icon } from "./icons";
import { SCALE_MAX, SCALE_MIN, prefs, setFit, setMode, setScale, setTheme } from "./prefs";
import type { Command, TabId } from "./commands";
import { showSteps } from "./guide";

const TAB_NAMES: Partial<Record<TabId, string>> = { file: "File", edit: "Edit", help: "Help" };

const word = (c: Command) => c.word ?? c.name.replace(/[^A-Za-z0-9]/g, "");
const keys = (c: Command) => [...(c.keys ?? []), ...(c.keyHint ? [c.keyHint] : [])];

function kbd(text: string): HTMLElement {
  return h("span", { class: "kbd" }, text);
}

export function showShortcuts(commands: Command[], tabs: { id: TabId; label: string }[]): void {
  const modal = document.getElementById("modal")!;
  const close = () => modal.classList.add("hidden");
  const filter = h("input", { type: "text", placeholder: "Find a command or key…", class: "modal-filter" }) as HTMLInputElement;
  const body = h("div", { class: "help-body" });
  const tabName = (id: TabId) => tabs.find((t) => t.id === id)?.label ?? TAB_NAMES[id] ?? id;
  const order: TabId[] = [...tabs.map((t) => t.id), "file", "edit", "help"];

  const fill = () => {
    const q = filter.value.trim().toLowerCase();
    const rows: Node[] = [];
    if (!q) {
      rows.push(
        h("div", { class: "help-intro" },
          h("p", {}, h("strong", {}, "Typing commands. "), "Type a command name anywhere (focus outside a text box) and it goes into the Command line at the bottom, like Rhino: ", kbd("Rectangle 80 50"), " ", kbd("Strap 600 25"), " ", kbd("Weight 500"), " ", kbd("Round 8"), " ", kbd("Grid 5"), " ", kbd("Units in"), " ", kbd("View pattern"), ". Lengths are in the project's units; 3in, 80mm and 8cm also work."),
          h("p", {}, kbd("↑"), kbd("↓"), " choose a match, ", kbd("Tab"), " completes, ", kbd("Enter"), " runs (", kbd("Space"), " runs a command that needs no numbers), ", kbd("Esc"), " cancels. ", kbd("Enter"), " on an empty line repeats the last command. ", kbd("↑"), " on an empty line goes back through what you typed."),
          h("p", {}, h("strong", {}, "In Simple mode "), "single letters do not act as shortcuts: typing a letter only starts the command line, and nothing depends on how fast you type. The shortcuts below with Ctrl, F-keys, Space, Delete, Esc and the arrows work in both modes."),
          h("p", {}, h("strong", {}, "With All tools, single-key shortcuts fire at once "), "(R, P, U, C, V, H, K, E, F, J, S, M, G, I, W, O, 0, 1, 3, 7, 9…). To type a word that starts with one of those letters, just keep typing: a second letter within half a second that continues a command name (\"re\", \"sa\", \"ex\") switches to the command line and undoes the tool change. A letter that is not a shortcut (A, B, D, L, N, Q, T, X, Y, Z) starts the command line straight away, and so does clicking it."),
          h("p", {}, h("strong", {}, "Finding a command. "), "Press ", kbd("S"), " for a search box at the mouse: type part of a name, ", kbd("↑"), kbd("↓"), " to choose, ", kbd("Enter"), " to run. It lists the commands you used last first. With All tools, a right-click (without dragging) on a piece, an edge, a corner, a hole, empty paper or the 3D leather opens a ring of the commands that fit it, with more below. Each toolbar group's name (CREATE ▾, MODIFY ▾…) lists every command in it; the pin beside one puts it on the toolbar."),
          h("p", {}, h("strong", {}, "Mouse. "), "3D: drag the leather to bend it (it stays where you leave it), Shift+drag moves a whole piece, drag empty space or right-drag to orbit, middle-drag pans, wheel zooms. 2D: right-drag or middle-drag or Space+drag pans, wheel zooms, Shift+click selects several pieces."),
        ),
      );
    }
    for (const tab of order) {
      const cmds = commands.filter((c) => c.tab === tab && (!q || `${c.name} ${word(c)} ${(c.aliases ?? []).join(" ")} ${keys(c).join(" ")} ${c.help}`.toLowerCase().includes(q)));
      if (!cmds.length) continue;
      rows.push(h("h2", {}, tabName(tab)));
      const table = h("table", { class: "report help-table" }, h("tr", {}, h("th", {}, "Command"), h("th", {}, "Type"), h("th", {}, "Keys"), h("th", {}, "What it does")));
      for (const c of cmds) {
        table.append(
          h(
            "tr",
            {},
            h("td", { class: "help-name" }, icon(c.icon, 18), h("span", {}, c.name)),
            h("td", { class: "help-word" }, word(c), c.args ? h("span", { class: "args" }, ` ${c.args}`) : null, c.aliases?.length ? h("div", { class: "aliases" }, c.aliases.join(", ")) : null),
            h("td", {}, ...keys(c).map(kbd)),
            h("td", { class: "help-desc" }, c.help),
          ),
        );
      }
      rows.push(table);
    }
    if (!rows.length) rows.push(h("p", { class: "hint" }, "Nothing matches."));
    body.replaceChildren(...rows);
  };
  filter.addEventListener("input", fill);
  filter.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    e.stopPropagation();
  });
  fill();
  modal.replaceChildren(h("div", { class: "modal-card help-card" }, h("div", { class: "help-head" }, h("h2", {}, "Commands and shortcuts"), filter), body, h("div", { class: "btn-row spaced" }, h("span", {}), button("Close", close, "quiet"))));
  modal.classList.remove("hidden");
  filter.focus();
}

// ---------- plain-English help ----------

const GUIDE: [string, string[]][] = [
  ["Start", ["Click New project, choose a category, then a pattern. The steps on the left take you from size to print."]],
  ["Add parts", ["Draw or click a piece, then click Add. Pockets and handles follow the mouse: click where they go. Flaps, backs and linings fit the whole piece. Each comes already sewn. Drag a dashed outline to move a part."]],
  ["Sew", ["Click Sew, then an edge. Edges of the same length light up green: click the one it sews to. Click the middle of a piece to sew on top of it."]],
  ["Resize", ["Click Resize, type the finished width or height and press Enter. Every piece changes together. To resize one piece, select it first."]],
  ["View in 3D", ["Click View in 3D to fold and sew the piece on screen. Drag the leather to bend it; it stays where you leave it. Put inside checks that a phone, cards or any size fits. Let go shows how it sits on its own. Reset returns it to the start."]],
  ["Check", ["Click Check pattern before you cut. It lists anything that will not fit together."]],
  ["Print", ["Click Print and choose Actual size (100%). Measure the test square on the first page with a ruler."]],
  ["Undo", ["Click Undo as many times as you need. Ctrl+Y redoes."]],
  ["Save", ["Click Save. Hidework also keeps a copy every minute; choose Resume last project after an unexpected close."]],
  ["Text size", ["Open Help, then Display settings, or press Ctrl and + or −."]],
  ["More tools", ["Click All tools for every command, the simulation controls and export. Click Simple to go back."]],
];

export function showGuide(openShortcuts: () => void): void {
  const modal = document.getElementById("modal")!;
  const close = () => modal.classList.add("hidden");
  modal.replaceChildren(
    h(
      "div",
      { class: "modal-card guide-card" },
      h("div", { class: "help-head" }, h("h2", {}, "Help")),
      h(
        "div",
        { class: "guide-body" },
        ...GUIDE.map(([title, lines]) => h("section", { class: "guide-sec" }, h("h3", {}, title), ...lines.map((l) => h("p", {}, l)))),
      ),
      h("div", { class: "btn-row spaced" }, button([icon("steps", 16), "Show steps"], () => { close(); showSteps(); }, "big"), button([icon("keyboard", 16), "Commands and shortcuts"], () => { close(); openShortcuts(); }, "quiet big"), button("Close", close, "primary big")),
    ),
  );
  modal.classList.remove("hidden");
}

// ---------- text size and colours ----------

/** A small drawing of the window, for the choices in Display settings. */
function preview(theme: "leather" | "light" | "contrast", bars: "simple" | "full" = "simple", scale = 1): SVGSVGElement {
  const c = {
    leather: { bar: "#2a211b", side: "#23201e", line: "#d8c08e", btn: "#b5713a", text: "#ece7e0", view: "#e9ddc6" },
    light: { bar: "#efe6d8", side: "#f8f6f3", line: "#a97f42", btn: "#a8642f", text: "#3a2814", view: "#efe2c4" },
    contrast: { bar: "#000000", side: "#000000", line: "#ffd400", btn: "#ffd400", text: "#ffffff", view: "#f6ecd3" },
  }[theme];
  const n = bars === "simple" ? 5 : 14;
  const step = bars === "simple" ? 15 : 8.4;
  const buttons = Array.from({ length: n }, (_, i) => `<rect x="${8 + i * step}" y="${bars === "simple" ? 13 : i % 2 ? 12 : 12}" width="${bars === "simple" ? 8 : 5}" height="${bars === "simple" ? 7 : 5}" rx="1.4" fill="${c.btn}"/>` + (bars === "simple" ? `<rect x="${7 + i * step}" y="21.5" width="10" height="1.8" rx=".9" fill="${c.text}"/>` : `<rect x="${8 + i * step}" y="19" width="5" height="4" rx="1" fill="${c.text}" opacity=".6"/>`)).join("");
  const s = 26 * scale;
  const wrap = document.createElement("span");
  wrap.innerHTML = `<svg class="preview" viewBox="0 0 132 74" aria-hidden="true"><rect width="132" height="74" fill="${c.side}"/><rect width="132" height="26" fill="${c.bar}"/><rect x="6" y="4" width="22" height="2.6" rx="1.3" fill="${c.text}"/>${buttons}<path d="M4 25h124" stroke="${c.line}" stroke-width="1" stroke-dasharray="3 2"/><rect x="30" y="28" width="102" height="46" fill="${c.view}"/><rect x="5" y="33" width="19" height="2" rx="1" fill="${c.text}" opacity=".7"/><rect x="5" y="39" width="14" height="2" rx="1" fill="${c.text}" opacity=".5"/><rect x="5" y="45" width="17" height="2" rx="1" fill="${c.text}" opacity=".5"/><rect x="${81 - s}" y="${51 - s * 0.62}" width="${s * 2}" height="${s * 1.24}" rx="3" fill="#b5713a" stroke="#3a1c08"/><rect x="${84 - s}" y="${54 - s * 0.62}" width="${s * 2 - 6}" height="${s * 1.24 - 6}" rx="1.5" fill="none" stroke="#f3e4bd" stroke-dasharray="2.4 1.6"/></svg>`;
  return wrap.firstChild as SVGSVGElement;
}

export function showSettings(): void {
  const modal = document.getElementById("modal")!;
  const close = () => modal.classList.add("hidden");
  const fill = () => {
    const pct = Math.round(prefs.size * 100);
    const choice = (on: boolean, label: string, pic: SVGSVGElement | null, act: () => void) =>
      h("button", { type: "button", class: `choice${on ? " on" : ""}`, "aria-pressed": on ? "true" : "false", onclick: () => { act(); fill(); } }, pic, h("strong", {}, label));
    modal.replaceChildren(
      h(
        "div",
        { class: "modal-card settings-card" },
        h("h2", {}, "Display settings"),
        h("h3", {}, "Size"),
        h(
          "div",
          { class: "size-row" },
          h("button", { type: "button", class: "btn big", disabled: prefs.size <= SCALE_MIN, onclick: () => { setScale(prefs.size - 0.1); fill(); } }, "Smaller"),
          h("span", { class: "size-now" }, `${pct}%`),
          h("button", { type: "button", class: "btn big", disabled: prefs.size >= SCALE_MAX, onclick: () => { setScale(prefs.size + 0.1); fill(); } }, "Bigger"),
        ),
        h("p", { class: "hint" }, "Ctrl and + or −. Ctrl+0 resets."),
        h(
          "div",
          { class: "choice-row" },
          choice(prefs.fit, "Follow the window", null, () => setFit(true)),
          choice(!prefs.fit, "Fixed", null, () => setFit(false)),
        ),
        h("h3", {}, "Colours"),
        h(
          "div",
          { class: "choice-row" },
          choice(prefs.theme === "leather", "Leather", preview("leather"), () => setTheme("leather")),
          choice(prefs.theme === "light", "Light", preview("light"), () => setTheme("light")),
          choice(prefs.theme === "contrast", "High contrast", preview("contrast"), () => setTheme("contrast")),
        ),
        h("h3", {}, "Toolbar"),
        h(
          "div",
          { class: "choice-row" },
          choice(prefs.mode === "simple", "Simple", preview(prefs.theme, "simple"), () => setMode("simple")),
          choice(prefs.mode === "full", "All tools", preview(prefs.theme, "full"), () => setMode("full")),
        ),
        h("div", { class: "btn-row spaced" }, h("span", {}), button("Done", close, "primary big")),
      ),
    );
  };
  fill();
  modal.classList.remove("hidden");
}
