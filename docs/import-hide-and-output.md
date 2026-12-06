# Import, Hide Layout, Costing, and Output

Hidework bridges digital pattern drafting with physical leatherworking workflows: bringing in existing vector patterns or paper photos, laying pieces out on real hides around flaws, pricing a build, and exporting true-scale files for printers, lasers, CNC routers, and 3D printers.

## Bringing in patterns (`File > Bring in a pattern`)

### Vector pattern files (SVG, DXF, PDF)

Hidework imports true-scale vector geometry from Inkscape, Adobe Illustrator, Fusion 360, and other CAD tools:

- **SVG**: supports paths, primitives, groups, symbols/`<use>`, CSS transforms, Inkscape labels, and Illustrator 72-dpi scaling.
- **ASCII DXF**: supports `LINE`, `LWPOLYLINE`, `POLYLINE` (including bulges), `ARC`, `CIRCLE`, `ELLIPSE`, `SPLINE` (NURBS/B-splines refitted to cubic Beziers within 0.02 mm), `INSERT` blocks, and `$INSUNITS`. Binary DXF files are not supported.
- **Vector PDF / AI**: parses PDF vector paths, `Form` XObjects, `MediaBox`, and `UserUnit`, and automatically strips page-background rectangles. Encrypted PDFs are rejected.

**Automatic leather pattern recognition**:

- Closed outer contours become pattern pieces (curves are fitted to cubic Beziers with sharp-corner preservation).
- Small inner circles and oblongs become punched holes or slots.
- Dotted/dashed lines or small repeated dots running just inside an edge are converted to stitched edges.
- Axis-aligned lines crossing a piece become fold lines.
- Optional unit override (`auto`, `mm`, `in`, `cm`, `pt`) corrects files saved without explicit units.

### Tracing a photo or scan of a paper pattern

Switch to the **A photo of a pattern** tab to trace a PNG or JPEG photograph or scan:

1. Open the image (EXIF rotation is applied automatically).
2. Set the scale using one of two calibration modes:
   - **Two-point ruler**: click two points on the photo whose real distance you measured (for example two marks on a cutting mat or ruler) and enter that length.
   - **Four corners of Letter or A4 paper**: click the four corners of a sheet of Letter or A4 paper visible in the photo. Hidework applies a projective homography to straighten an angled phone photo and set the exact scale in one step.
3. Adjust the darkness threshold and foreground detection (`auto`, `dark`, or `light`) if needed.
4. Hidework extracts contours with sub-pixel marching squares, fits smooth cubic Beziers, previews the measured piece dimensions, and imports the resulting pieces beside your current pattern.

## Hide layout, nesting, and costing (`File > How many can I make?`)

Open the three-tab Hide Layout dialog from **File > How many can I make?**, **Output > Leather > Hide layout**, or the command `HideLayout`:

### 1. Your leather

- Pick from **10 built-in hide and panel presets**: Whole hide (`whole`), Side (`side`), Half back (`half-back`), Double shoulder (`double-shoulder`), Shoulder (`shoulder`), Belly (`belly`), Goatskin (`goat`), Lambskin (`lamb`), 12 x 12 in panel (`panel-12x12`), and 12 x 24 in panel (`panel-12x24`), or specify custom panel dimensions.
- Mark real flaws directly on the hide outline across **6 flaw types** (scar, brand, hole, thin spot, loose grain, mark) with **minor** or **major** severity.
- Hidework models leather quality zones (**Grade A, B, C**) and the **backbone** line automatically from the hide shape.

### 2. How many can I make? (Nesting)

- Configure per-piece visibility/grade rules, cutting margin, spacing, grain alignment mode (`all`, `long` straps only, or `none`) with angle tolerance, and number of sets to nest.
- Runs a time-budgeted bitmap nester (`nest_on_hide`, default 1.5 s) that keeps straps aligned with the backbone, avoids marked flaws, respects quality zones, handles mirrored pairs, and reports yield percentage and piece counts.
- Export or print the nested cutting map directly as an SVG cutting sheet.

### 3. What does it cost? (BOM and costing)

Hidework provides both a quick **Bill of Materials** (in the inspector and over MCP) and a full **Costing** breakdown:

- **Leather**: area per material in `ft^2` (with configurable cutting waste percentage, or actual nested share) and material cost from price per `ft^2`.
- **Thread and lace**: deduplicated seam length, stitch hole count, and required thread/lace length adjusted by stitch type factor.
- **Adhesives**: glued seam bands and laminate face areas with estimated glue mass in grams.
- **Hardware**: itemized counts and default per-item prices for all 23 hardware kinds.
- **Labour and pricing**: editable hourly rate and time estimates (cutting, pricking, stitching, edge finishing, skiving, setting hardware, gluing, assembly), consumables, overhead percentage, and wholesale/retail markup and margin calculations.

## Printing and fabrication output

### Tiled true-scale PDF (`File > Print template` or `Export > Export PDF`)

- Supports **Letter** and **A4** paper with 12 mm margins, alignment trim frames, registration ticks, and a page map.
- Includes **1 inch** and **25 mm** verification squares on page 1. Always print at **Actual size (100%)**, never "Fit to page", and measure a test square with a ruler before cutting leather.
- **Automatic page packing** (`fewestPages`, default): packs pieces onto the fewest sheets of paper and keeps any piece that fits on one sheet intact without splitting it across pages. An `asDrawn` layout mode is also supported in the core and `page_count` check.
- Tooling designs print as guide lines; lettering prints as text.

### SVG sheet (`Export > Export SVG sheet`)

- Exports a single true-scale SVG in millimetres containing all cut lines, stitch lines and holes, folds, skive zones, glue bands, crease lines, tooling guides, marks, grain arrows, labels, and scale test squares.

### Laser-cut SVG (`Export > Laser-cut the template`)

- Colour-coded for laser cutters:
  - **Red**: cut lines (outer outlines, holes, slots) with optional **kerf compensation** (`kerfMm`)
  - **Blue**: score lines (folds and stitch guides)
  - **Black**: engraved labels and marks
- Optionally filter to specific piece IDs and set stitch-hole cutout diameter (`stitchHoleMm`).

### Layered DXF (`Export > DXF for laser or CNC`)

- Exports R12-compatible DXF in millimetres (y-up) separated into four layers:
  - `CUT`: outer cut contours (with kerf compensation)
  - `HOLES`: punched holes, slots, and stitch holes
  - `SCORE`: fold lines and marks
  - `TEXT`: piece labels

### 3D-printable STL stencil (`Export > 3D-print a stencil (STL)`)

- Generates a watertight binary STL plate (configurable thickness `plateMm`) for each selected piece, triangulated with every punch hole, slot, and stitch hole cut all the way through so you can trace or prick directly through the printed stencil.

### Images and headless CLI export

- **2D / 3D PNG snapshots**: save directly from **File > Save an image** (`Image3D`, `ImagePattern`).
- **Headless CLI export** (no GUI required):

```bash
cargo run -p hidework-core --example export -- card-wallet out-dir letter
```
