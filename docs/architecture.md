# Architecture, File Format, and Developer Guide

Hidework is a Rust and TypeScript desktop application built on **Tauri 2**. All pattern geometry, physics simulation, checking, nesting, import, and fabrication export live in a pure-Rust core crate; the desktop shell exposes those operations via Tauri IPC commands to a Canvas 2D and Three.js interface.

## Workspace layout

```text
Hidework/
├── crates/
│   ├── hidework-core/   # Pure Rust: pattern model, geometry, craft, DRC, physics,
│   │                    # XPBD & drape solvers, import/trace, hide nesting, costing,
│   │                    # PDF/SVG/DXF/STL export, 52 templates
│   ├── hidework-mcp/    # Stdio JSON-RPC 2.0 MCP server (76 tools)
│   └── hidework-gpu/    # Experimental wgpu/WGSL compute backend (not wired into app)
├── src-tauri/           # Tauri 2 desktop shell, 55 IPC commands, loopback control server
├── ui/                  # TypeScript + Vite frontend (Canvas 2D pattern + Three.js 3D)
│   ├── index.html       # Main app entry
│   ├── gallery.html     # Dev-only 3D hardware and bag visual test gallery
│   └── src/             # UI modules and ui/src/hardware/ procedural 3D meshes
├── tools/
│   └── devbridge/       # Standalone HTTP bridge (127.0.0.1:1430) for browser-only UI dev
└── docs/                # User, MCP, architecture, and historical design/gap docs
```

## Core modules (`crates/hidework-core/src/`)

| Area | Modules |
|---|---|
| Data model & geometry | `model.rs`, `geom.rs`, `compute.rs`, `generators.rs` |
| Craft, templates & bags | `craft.rs`, `templates.rs`, `library.rs`, `bags.rs`, `arrange.rs`, `tooling.rs` |
| Design checking | `check.rs` (19 pattern passes), `sim/diagnose.rs` (11 3D checks) |
| Simulation & physics | `physics.rs`, `mesh.rs`, `bend.rs`, `contact.rs`, `banded.rs`, `bandsolve.rs`, `drape.rs`, `sim.rs`, `sim/carry.rs`, `sim/export.rs`, `sim/dragtest.rs` |
| Import & tracing | `import/{mod,svg,dxf,pdf,fit,build}.rs`, `trace.rs` |
| Hide layout & costing | `hide.rs`, `nest.rs`, `bom.rs`, `costing.rs` |
| Sheet & fabrication output | `sheet.rs`, `svg.rs`, `pdf.rs`, `print.rs`, `fab.rs` |

## Runtime data flow

1. **Interactive UI**: User edits mutate `state.project` through `edit()` in `ui/src/store.ts` (recording an undo snapshot), trigger `compute_project` in Rust to derive compensated cut outlines, stitch runs, and seam join reports, and schedule a debounced live 3D rebuild (`sim_start` with `carry: true`) when the 3D window is visible.
2. **3D stepping**: `ui/src/view3d.ts` calls `sim_step(frames)`, receiving tightly packed little-endian `f32` vertex buffers directly via `tauri::ipc::Response`, updating Three.js meshes and instanced stitches/hardware without JSON overhead.
3. **AI control (MCP)**: `hidework-mcp` forwards stdio `tools/call` requests over loopback HTTP (`POST /rpc` with `X-Hidework-Token`) to `src-tauri/src/control.rs`, which emits a `hw-control` event into the webview (`ui/src/control.ts`), awaits completion and optional PNG capture, and replies via `control_reply`.

## The `.hidework` project file format

`.hidework` files are UTF-8 camelCase JSON documents (`format: "hidework-project"`, `version: 1`):

```json
{
  "format": "hidework-project",
  "version": 1,
  "name": "Fold-over card wallet",
  "units": "mm",
  "materials": [
    {
      "id": "m1",
      "name": "Veg-tan goatskin",
      "kind": "leather",
      "thicknessMm": 1.190625,
      "physics": {
        "densityKgM3": 850,
        "bendingModulusMpa": 30,
        "tensileModulusMpa": 90,
        "anisotropy": 0.85,
        "biasStiffness": 0.9,
        "friction": 0.6
      },
      "costPerSqft": null,
      "color": null
    }
  ],
  "pieces": [
    {
      "id": "body",
      "name": "Wallet body",
      "materialId": "m1",
      "position": { "x": 20, "y": 20 },
      "vertices": [{ "x": 0, "y": 0 }],
      "edges": [{ "type": "line", "stitched": true, "skiveMm": 0, "finish": "raw", "turnMm": 0, "crease": false }],
      "cutCount": 1,
      "seamAllowanceMm": 0,
      "stitch": { "marginMm": 3, "pitchMm": 3.85, "holeMm": 1, "kind": "saddle", "rows": 1, "rowGapMm": 0 },
      "folds": [{ "id": "f1", "orientation": "horizontal", "position": 60, "contentsMm": 4 }],
      "holes": [],
      "grainDeg": 90,
      "notes": "",
      "hardware": [],
      "marks": [],
      "tooling": [],
      "place": null
    }
  ],
  "joins": [
    {
      "id": "j1",
      "a": { "pieceId": "body", "edges": [1] },
      "b": { "pieceId": "body", "edges": [2] },
      "construction": "edgeToEdge",
      "glue": "none",
      "glueWidthMm": 0,
      "insertMaterialId": null,
      "insertMm": 0
    }
  ],
  "thread": null,
  "threadColor": null,
  "form": null,
  "laminates": []
}
```

### Key schema rules

- Every length is stored in millimetres regardless of `units` (`"mm"` or `"in"`).
- `Edge` uses an internally tagged `type`: `"line"` or `"cubic"` (with absolute piece-local `c1` and `c2` control points).
- `vertices` and `edges` must have identical lengths (`>= 3`); `edges[i]` runs from `vertices[i]` to `vertices[(i + 1) % n]`.
- `folds`, `holes`, `hardware`, `marks`, and `tooling` coordinates are stored in **uncompensated design coordinates**; `compute()` applies fold compensation dynamically.
- `joins` with an empty `b.edges` array represent face-sewn attachments (patch pockets, tabs, appliques).

## Development and testing

### Prerequisites

- Rust (stable toolchain)
- Node.js 20+
- Windows: MSVC Build Tools and WebView2 runtime

### Run the desktop app in development

```bash
npm install
npm run tauri dev
```

Note: `Cargo.toml` sets `[profile.dev.package.hidework-core] opt-level = 3` so the physics solver stays responsive during dev runs and tests.

### Run the UI in a regular browser

For fast CSS/layout iteration or visual inspection in Chrome/Edge without launching Tauri, start the local HTTP dev bridge alongside Vite:

```bash
cargo run --manifest-path tools/devbridge/Cargo.toml
npm run dev
```

- Main UI: `http://localhost:1420/`
- Hardware and bag 3D test gallery: `http://localhost:1420/gallery.html` (supports `?scene=hardware`, `?scene=kind`, `?scene=bag`)

Note: `tools/devbridge` stubs file exports and does not currently expose the import, hide layout/nesting/costing, tooling design, or 3D diagnose commands.

### Verification commands

```bash
# TypeScript type-check and production frontend bundle
npm run build

# Core Rust unit, geometry, template, print, import, nesting, and physics tests
cargo test -p hidework-core

# MCP server compilation check
cargo check -p hidework-mcp

# Experimental GPU backend parity tests and benchmarks (requires Vulkan/DX12/Metal GPU)
cargo test --release -p hidework-gpu
cargo run --release -p hidework-gpu --example bench
```

### Building Windows installers

```bash
npx tauri build
```

This runs `npm run build && cargo build --release -p hidework-mcp`, bundles `hidework-mcp.exe` next to `hidework.exe`, associates `.hidework` files, and outputs installers to:

- `target/release/bundle/nsis/` (per-user `Hidework_<version>_x64-setup.exe`)
- `target/release/bundle/msi/` (MSI package for managed installs)

## Licensing

Hidework is dual-licensed under **MIT** or **Apache-2.0**, at your option. Interface icons are generated by `npm run assets` (`tools/assets.mjs`) from Phosphor Icons and Tabler Icons, both MIT; their licences ship in `ui/public/licenses`. Bundled fonts (`Cinzel`, `EB Garamond`) use the SIL Open Font License; Three.js is MIT; Rust import dependencies (`roxmltree`, `lopdf`, `image`) are MIT or Apache-2.0.
