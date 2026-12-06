# Hidework

Open-source desktop software for designing leather goods (wallets, bags, journal covers, belts, straps, cases, and home goods) and thick materials such as waxed canvas. Draft 2D patterns, pick stitches, seams, adhesives, hardware, and tooling, test how the finished piece folds and drapes in live 3D simulation, lay pieces out on a hide, and output true-scale templates for printing, laser cutting, CNC, or 3D printing.

![Hidework workspace in All tools mode](docs/usability-2026-11/after-all-tools-mode.jpg)

## Documentation

- [User Guide](docs/user-guide.md): Simple mode vs All tools mode, welcome screen, dockable workbench, keyboard shortcuts, and Rhino-style command line.
- [Pattern Drafting, Craft Catalogue, and Templates](docs/pattern-and-craft.md): Drawing and sketch booleans, fold compensation, generators, bag builder, stitches, threads, hardware, tooling, pattern checker, and all 52 templates.
- [3D Simulation and Material Physics](docs/simulation-and-physics.md): Live XPBD simulation, 3D bag arrangement, stress map and carrying capacity, adaptive quality, fabric drape test bench, material presets, and cantilever calibration.
- [Import, Hide Layout, Costing, and Output](docs/import-hide-and-output.md): SVG/DXF/PDF import, photo tracing with perspective correction, hide flaw mapping and nesting, BOM/costing, and PDF/SVG/Laser/DXF/STL output.
- [AI Control (MCP Server Reference)](docs/mcp.md): Setup and full reference for `hidework-mcp` (74 tools and 4 resources over stdio).
- [Architecture, File Format, and Developer Guide](docs/architecture.md): Crate layout, runtime data flow, `.hidework` JSON schema, dev workflow, and testing.

Historical planning and research notes:
- [Feature survey (2026-11)](docs/research-2026-11-feature-survey.md)
- [Feature gaps and work packages (2026-11)](docs/feature-gaps-2026-11.md)
- [Experimental GPU solver README](crates/hidework-gpu/README.md)

## Key capabilities

### Easy to start, deep when needed
- **Welcome screen and 52 templates**: start from categorized patterns (wallets, card holders, bags, covers, cases, outdoor sheaths, straps, small goods, and home items), a blank sheet, an imported pattern, or a traced photo.
- **Simple mode and All tools mode**: Simple mode keeps one short row of labelled buttons, plain-English controls, and a 5-step checklist. All tools mode opens a Fusion-style workbench with 5 workspaces, dockable panels, command search (`S`), right-click marking menus, a history timeline, and a Rhino-style command line.
- **Readable at any scale**: 85% to 200% text/button scaling (`Ctrl++` / `Ctrl+-`), Leather, Light, and High-contrast themes, and automatic crash recovery.

### 2D pattern bench and leathercraft catalogue
- **Drawing and reshaping**: 8 shape tools (rectangle, rounded rectangle, circle, oval, pen, mirror half, slot, strap end) with New, Add, and Cut sketch booleans (`Tab`), direct curve bending, inline edge length/angle entry, Smart Snap (`F10`), and fractional inch or millimetre input (`3 1/2`, `4-1/2"`, `90 mm`).
- **Leather-specific geometry**: automatic fold compensation (`pi * (contents + thickness) / 2`), even pricking-iron hole spacing, seam join checks, oblong slots, per-edge skive zones and edge finishes, corner rounding, V darts, and generators for straps/belts, gussets, round gussets, linings, and 5 bag styles.
- **Craft catalogue**: 12 stitch and lacing types (1 to 4 rows), 12 thread and lace profiles with breaking strengths, 8 seam constructions (including face-sewn patch seams), 5 adhesives and full-face laminates, 23 hardware items in 5 metal finishes, 7 surface mark types, and 11 leather-tooling tools with 7 ready-made designs.
- **Pattern checker and 3D diagnostics**: 19 pattern check passes (26 check codes, most with one-click fixes) plus isolated 3D structural testing.

### Live 3D simulation and fabric test bench
- **Live 3D preview**: pieces fold at fold lines, arrange on a 3D bag form, sew along seams, and fasten at matching hardware. Edit the 2D pattern and the 3D model updates in place.
- **Interactive testing**: pull leather with the mouse (`Shift+drag` moves whole pieces), pin points (`I`), hang weights (`W`), drop rigid objects (`O`), test over props (floor, table edge, pedestal, hook bar), inspect the stress map (`Shift+S`), and estimate carrying capacity (safety factor 2).
- **Calibrated physics**: CPU XPBD solver with 16 substeps (up to 64 on rollback recovery), implicit per-piece bending (envelope Cholesky), spatial-hash point-triangle and edge-edge self-collision, and Auto quality scaling (Fast / Balanced / Detailed).
- **Fabric test bench**: compare up to 4 materials or thicknesses side by side across Cantilever (ASTM D1388), Cusick Pedestal, and Hang tests using 11 built-in presets or your own strip-test calibration.

### Import, hide layout, costing, and fabrication output
- **Import and trace**: bring in true-scale SVG, ASCII DXF, or vector PDF files, or trace a photo of a paper pattern using two-point ruler scaling or four-corner Letter/A4 perspective correction.
- **Hide layout and costing**: pick from 10 hide/panel presets, mark scars and flaws, nest pieces along the backbone avoiding flaws, and calculate full material, hardware, and labour costs.
- **True-scale output**: tiled/packed Letter and A4 PDFs with 1 in and 25 mm test squares, SVG sheets, kerf-compensated colour-coded laser SVG, layered R12 DXF (`CUT`, `HOLES`, `SCORE`, `TEXT`), and watertight 3D-printable STL stencils.

### AI control (MCP)
`hidework-mcp` is a stdio Model Context Protocol server exposing 74 tools and 4 read-only resources that drive the running Hidework app over a loopback control channel (`~/.hidework/control.json`). Register it with Claude Code:

```bash
claude mcp add hidework -- C:\Programs\Hidework\target\release\hidework-mcp.exe
```

See [docs/mcp.md](docs/mcp.md) for full setup instructions and all 74 tools.

## Install

Windows: run `Hidework_<version>_x64-setup.exe`. It installs for the current user without administrator privileges, creates Start menu and desktop shortcuts, associates `.hidework` files, and installs `hidework-mcp.exe` next to the app. An `.msi` package is also built for managed installs.

## Build from source

Requires Rust (stable), Node.js 20+, and on Windows the MSVC Build Tools and WebView2.

```bash
npm install
npm run tauri dev
```

Build Windows installers (output lands in `target/release/bundle/nsis` and `target/release/bundle/msi`):

```bash
npx tauri build
```

Run the interface in a browser during development:

```bash
cargo run --manifest-path tools/devbridge/Cargo.toml
npm run dev
```

Export a template without launching the app:

```bash
cargo run -p hidework-core --example export -- card-wallet out-dir letter
```

Run the core test suite:

```bash
cargo test -p hidework-core
```

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. Bundled fonts (`Cinzel`, `Cinzel Decorative`, `EB Garamond`) are under the SIL Open Font License; Three.js is MIT; import crates (`roxmltree`, `lopdf`, `image`) are MIT or Apache-2.0.
