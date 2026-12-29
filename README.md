<div align="center">

<img src="ui/public/seal.png" width="104" alt="Hidework">

# Hidework

**Design leather goods, see them in 3D, and print the pattern at true size.**

[![Licence: MIT or Apache-2.0](https://img.shields.io/badge/licence-MIT%20or%20Apache--2.0-a8683a)](#licence)
![Windows](https://img.shields.io/badge/platform-Windows-74838f)
![Rust](https://img.shields.io/badge/core-Rust-dcae48)
![Tauri 2](https://img.shields.io/badge/app-Tauri%202-dcae48)

[Get started](#get-started) · [Features](#features) · [Documentation](#documentation) · [Contributing](CONTRIBUTING.md)

</div>

![A boxed tote in Hidework: the simulated bag on the left, its flat pattern on the right](docs/images/workbench.jpg)

Hidework is free, open-source desktop software for wallets, bags, covers, belts, straps, sheaths and anything else cut from leather or waxed canvas. Draw the flat pattern, choose stitches, seams and hardware, then watch the leather fold, sew itself together and settle under its own weight. When it looks right, print it, cut it on a laser, or lay it out on your hide.

## Features

<table>
<tr>
<td width="50%" valign="top">

**Start from something real**

52 templates, a blank page, a drawing you already have, or a photo of a paper pattern. Simple mode keeps one row of labelled buttons; All tools opens the full workbench.

**Add parts that come ready sewn**

Pockets, handles, flaps, linings and backs drop into place already cut and stitched. Drag a pocket's outline to move it.

</td>
<td width="50%"><img src="docs/images/welcome.jpg" alt="The welcome screen, with patterns sorted by what they make"></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/stress-map.jpg" alt="A tote with the stress map on"></td>
<td width="50%" valign="top">

**Test it before you cut**

Bend the leather into a pose and it stays there. Put a phone, cards or any size inside to check the fit, let go to see whether it stands, and hang weights from it. The stress map shows where it strains, and Hidework estimates how much it can carry.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Built around leathercraft**

Folds allow for the thickness of the leather. Stitch holes space themselves evenly for your pricking iron. Rivets, snaps, buckles, zips, edge finishes, skiving and tooling are all part of the pattern.

</td>
<td width="50%"><img src="docs/images/light-theme.jpg" alt="A knife sheath pattern in the light theme"></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/images/narrow-window.jpg" width="330" alt="Hidework in a narrow window, with the 3D view above the pattern"></td>
<td width="50%" valign="top">

**Fits your screen**

Text, buttons and panels grow and shrink with the window. In a narrow window the 3D view moves above the pattern. Leather, light and high-contrast themes, with text from 85% to 200%.

</td>
</tr>
</table>

### Everything else

| | |
|---|---|
| **Drawing** | Eight shape tools with add and cut, curve bending, typed edge lengths and angles, smart snapping, millimetres or fractional inches |
| **Mannequin** | Seven sizes or your own measurements; pieces cut to fit an arm, leg, waist, neck or chest; strap lengths for a bag on the shoulder or across the body |
| **Generators** | Straps and belts, gussets, linings, and five styles of bag |
| **Craft catalogue** | 12 stitch and lacing types, 12 threads and laces, 8 seam constructions, 5 adhesives, 23 hardware items in 5 finishes, 11 tooling tools |
| **Pattern check** | Finds seams that do not match, holes too near an edge and more, most with a one-click fix |
| **Materials** | Leathers and canvases with real thickness, weight and stiffness, a drape test bench, and calibration from a strip of your own hide |
| **Import** | SVG, DXF, PDF, or a photo corrected for perspective |
| **Hide layout** | Nest pieces on a hide around its flaws, with materials, hardware and labour costed |
| **Output** | Tiled Letter or A4 PDF with test squares, SVG, laser SVG with kerf, layered DXF, and STL stencils for 3D printing |
| **AI control** | An [MCP server](docs/mcp.md) with 80 tools, so an assistant such as Claude can work in the open project with you |

## Get started

There is no download yet, so build it from source. You need [Rust](https://rustup.rs) (stable) and [Node.js](https://nodejs.org) 20 or newer. On Windows you also need the MSVC Build Tools and WebView2, which Windows 11 already has.

```bash
git clone https://github.com/jacobbarglof/hidework.git
cd hidework
npm install
npm run tauri dev
```

To make an installer:

```bash
npx tauri build
```

It appears in `target/release/bundle`. It installs for the current user without administrator rights and opens `.hidework` files.

### Connect an AI assistant

The installer puts `hidework-mcp.exe` next to the app. From a source build, register it with Claude Code like this:

```bash
claude mcp add hidework -- <path to hidework>/target/release/hidework-mcp.exe
```

The [MCP guide](docs/mcp.md) covers other assistants and lists every tool.

## Documentation

| Guide | What it covers |
|---|---|
| [User guide](docs/user-guide.md) | The two modes, the workbench, shortcuts and the command line |
| [Patterns and craft](docs/pattern-and-craft.md) | Drawing, folds, generators, stitches, hardware, tooling and all 52 templates |
| [Simulation and physics](docs/simulation-and-physics.md) | How the leather behaves, the stress map, materials and calibration |
| [Import, hide layout and output](docs/import-hide-and-output.md) | Bringing patterns in, nesting, costing, printing and cutting |
| [MCP reference](docs/mcp.md) | Setup and every tool |
| [Architecture](docs/architecture.md) | Code layout, the `.hidework` file format, and testing |

Older planning notes: [feature survey](docs/research-2026-11-feature-survey.md), [feature gaps](docs/feature-gaps-2026-11.md), [experimental GPU solver](crates/hidework-gpu/README.md).

## How it is built

| Folder | |
|---|---|
| `crates/hidework-core` | Geometry, folds, stitches, simulation, import and export, in Rust |
| `crates/hidework-mcp` | The MCP server |
| `crates/hidework-gpu` | Experimental GPU solver |
| `src-tauri` | The desktop app |
| `ui` | The interface, in TypeScript with Three.js |

Bug reports, patterns and code are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE-MIT) or [Apache 2.0](LICENSE-APACHE), whichever you prefer. The bundled fonts (Cinzel and EB Garamond, used for lettering on the leather) are under the SIL Open Font License, and Three.js is MIT. Interface icons come from [Phosphor](https://phosphoricons.com) and [Tabler](https://tabler.io/icons), both MIT ([licences](ui/public/licenses)); leather tools they do not have are drawn for Hidework.
