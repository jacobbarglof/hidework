# Pattern Drafting, Craft Catalogue, and Templates

This reference covers Hidework's 2D pattern tools, geometry rules, leathercraft catalogue, pattern checker, and the 52 built-in starter templates.

## Units and coordinates

- Internal geometry is stored in **millimetres** (`mm`). Projects can display either millimetres (`mm`) or inches (`in`, formatted to the nearest 1/32 inch).
- Every length input accepts decimals, fractions (`3/8`), mixed numbers (`3 1/2`, `3-1/2`), and unit suffixes (`mm`, `cm`, `m`, `in`, `inch`, `"`, `ft`, `'`).
- Inch projects default grid snapping to 1/8 inch.
- Piece coordinates are local to the piece with `+x` right and `+y` down. Each piece's `position` places its local origin on the template sheet. Edge `i` runs from vertex `i` to vertex `(i + 1) mod N`.

## Drawing and editing pieces

### Shape tools and sketch booleans

Hidework provides 8 drawing tools:

1. **Rectangle** (`R`)
2. **Rounded rectangle** (`U`)
3. **Circle** (`C`)
4. **Oval** (`Shift+E`)
5. **Draw freely / Pen** (`P`): hold the button and draw the shape by hand; it is smoothed and closed when you let go. Or click for corners, dragging while clicking for cubic Bezier curves (after the first point; hold Alt to pull a curve from the first).
6. **Mirror half** (`Shift+M`): draw one half beside a vertical centre line; the opposite side mirrors automatically.
7. **Slot shape** (`Shift+U`): stadium/pill outline with rounded ends.
8. **Strap end** (`Shift+N`): straight strap tip with a round or pointed end.

Every drawing tool supports three Fusion-style sketch modes (press `Tab` while drawing to cycle, or hold `Ctrl` to add):

- **New piece**: creates a separate pattern piece.
- **Add to a piece**: merges the new shape into the piece it overlaps or touches as one clean outline, carrying stitching around the joined perimeter.
- **Cut from a piece** (**Draw > Cut from piece**): removes the shape from the piece it overlaps. Over the edge it takes a bite out of the outline; wholly inside, it cuts a window. A window can be selected and deleted like a hole, prints and exports as a cut line, and is open in 3D. Across a fold it is cut from the flat leather exactly as drawn, allowance strip included.

With the Pen tool, you can also start on an existing piece's edge and finish back on an edge to add a tab or cut a notch while preserving cubic Bezier curves.

### Reshaping and Smart Snap

- Drag any corner vertex or whole edge to move it.
- Drag the round midpoint handle on an edge to bend it into a cubic Bezier curve.
- Double-click an edge to insert a vertex (`Shift+A`); select a vertex and press `Delete` to remove it.
- Click a selected edge to open the inline length/angle box (`Shift+L`, press `Tab` to switch between length and angle).
- **Resize** (`Size`) scales whole items proportionally while splicing strip, gusset, and strap mid-sections so sewn edges continue to match.
- **Smart Snap** (`F10`) snaps to corners, edge midpoints, edge projections, loop start points, mirror axes, 15-degree angles (`Shift`), horizontal/vertical alignment guides across pieces, and equal-length matches. Hold `Alt` to bypass snapping temporarily.

### Folds and fold compensation

A fold represents a 180-degree bend (horizontal or vertical, defined in uncompensated design coordinates). When leather folds around contents of thickness `contents_mm`, the outer layer needs extra material to wrap smoothly without pulling the edges short:

`fold_allowance_mm = pi * (contents_mm + leather_thickness_mm) / 2`

Hidework computes this shift automatically so the printed cut outline includes the extra allowance while your design coordinates stay clean and easy to edit.

### Generators

- **Strap / Belt** (`Strap`): generates a strap along `+x` with tip shape (`round`, `point`, `square`), optional folded buckle end, oblong buckle tongue slot, rivets, punched adjustment hole run, and edge stitching.
- **Gusset** (`add_gusset` / Browser action): builds a strip matching the exact stitch-line length of selected edges on a piece and auto-joins it.
- **Round piece with a side wall** (`RoundGusset`): generates a circle, oval, D-shape, or uses the selected piece together with a matching side wall (one end for cups/buckets, or two ends for cylinder cases and drum bags), automatically configured for 3D arrangement.
- **Lining** (`make_lining`): creates an inset copy of any piece's outline for linings or stiffeners.
- **Round corner** (`Shift+C`): fillets a straight corner to a chosen radius (like a corner punch) and renumbers affected seams.
- **V Dart** (`Shift+D`): cuts a V-shaped dart of chosen width and depth into a straight edge and joins its two sides.

### Bag builder

The Bag builder generates complete multi-piece bag patterns with matching seams, matching through-layer rivets/hardware, closures, pockets, bag feet, and 3D arrangement on a bag form.

- **5 bag styles**: `tote`, `boxedTote`, `messenger`, `bucket`, `zipPouch`.
- **Configurable options**: width, height, depth, corner radius, leather preset, thickness, seam construction, adhesive, stitch type, carry style (`none`, `handles`, `shoulder`, `both`) with handle/strap dimensions, closure (`none`, `magnetic`, `turnLock`, `snap`), flap length, interior pocket, bag feet, edge finish, and thread colour.

## Craft catalogue

### Stitches and lacing (12 types)

Each piece configures its stitch margin (edge to stitch line, default 3.0 mm), pricking iron pitch (default 3.85 mm), hole diameter or lacing slit length (default 1.0 mm), stitch type, row count (1 to 4), and row gap (default 4.0 mm). Holes are spaced evenly along each run so every run starts and ends on a hole.

| ID | Name | Category | Default pitch (mm) | Thread/lace factor |
|---|---|---|---|---|
| `saddle` | Saddle stitch | Hand (2 needles) | 3.85 | 4.0x |
| `running` | Running stitch | Hand (1 needle) | 4.0 | 1.6x |
| `backstitch` | Backstitch | Hand (1 needle) | 3.85 | 3.0x |
| `lockstitch` | Machine lockstitch | Machine | 4.0 | 3.0x |
| `cross` | Cross stitch | Decorative (2 needles) | 5.0 | 5.0x |
| `baseball` | Baseball stitch | Butt seam (2 needles) | 5.0 | 6.0x |
| `whip` | Whip stitch | Edge wrap | 4.0 | 3.5x |
| `blanket` | Blanket stitch | Edge wrap | 5.0 | 4.5x |
| `laceWhip` | Whip lacing | Lacing (slits) | 6.35 | 3.5x |
| `laceSingleLoop` | Single-loop lacing | Lacing (slits) | 6.35 | 7.0x |
| `laceDoubleLoop` | Double-loop lacing | Lacing (slits) | 6.35 | 9.0x |
| `laceCross` | Cross lacing | Lacing (slits) | 6.35 | 7.0x |

### Threads and laces (12 options)

Used for both BOM length estimates and 3D seam strength checks:

- **Threads**: `poly-0.45` (0.45 mm, 35 N), `poly-0.53` (0.53 mm, 45 N), `poly-0.6` (0.6 mm braided polyester, 60 N, default), `poly-0.8` (0.8 mm, 90 N), `poly-1.0` (1.0 mm, 130 N), `linen-18-3` (0.55 mm waxed linen, 45 N), `nylon-138` (0.4 mm bonded nylon, 85 N), `nylon-207` (0.5 mm, 125 N), `nylon-277` (0.6 mm, 170 N).
- **Laces**: `lace-goat-3` (3.0 mm goatskin lace, 120 N, default for lacing), `lace-kanga-3` (3.0 mm kangaroo lace, 220 N), `lace-calf-5` (5.0 mm calf lace, 180 N).

### Seam constructions (8 types)

`edgeToEdge`, `turned` (stitching hidden inside), `lapped`, `butt`, `welted`, `piped`, `bound`, and `zipper`. A join with an empty edge list on side B sews side A onto the face of piece B (for patch pockets, strap tabs, and appliques).

### Adhesives and laminates (5 types)

`none`, `contactCement` (1.2 MPa, 250 g/m^2), `waterContact` (0.9 MPa, 220 g/m^2), `pva` (0.6 MPa, 150 g/m^2), and `tape` (double-sided tape, 0.12 MPa). Adhesives apply both along seam glue bands and across full-face **Laminates** (two pieces glued face to face, such as linings, stiffeners, or doubled straps).

### Edge finishes (5 types)

`raw`, `burnished`, `painted`, `turned` (adds fold-over turn allowance, default 6.0 mm, plus a skive zone), and `bound`. Edges also support per-edge **skive zones** (`skiveMm`) and decorative **crease lines**.

### Hardware (23 items in 7 groups)

Each hardware item adds the punch holes, slits, or window it requires, contributes its mass to 3D simulation, and renders in 3D in **brass**, **nickel**, **gunmetal**, **copper**, or **black**. Fasteners placed through matching positions on two layers hold those layers together in 3D.

| Group | IDs | Notes |
|---|---|---|
| Rivets & screws | `rivet-s` (6 mm, 250 N), `rivet-m` (8 mm, 350 N), `rivet-l` (10 mm, 450 N), `copper-rivet` (9 mm, 700 N), `chicago-screw` (10 mm, 600 N) | Fastens layers in 3D |
| Closures | `snap-24` (15 mm, 45 N), `snap-20` (12.5 mm, 30 N), `magnet-18` (18 mm, 18 N), `turnlock-catch` (30 mm, 150 N), `turnlock-eyelet` (30 mm, 150 N), `sam-browne` (10 mm, 120 N) | Fastens layers in 3D |
| Eyelets | `grommet-10` (10 mm), `eyelet-5` (5 mm) | Cutout hole |
| Bag hardware | `bag-foot` (12 mm) | Bottom studs |
| Strap hardware | `d-ring`, `o-ring`, `square-ring`, `buckle`, `swivel-clasp`, `key-ring` (25 mm default) | `buckle` adds a tongue slot |
| Zippers | `zipper` (180 mm default) | Weight scales with length |
| Decoration | `plaque` (40 mm), `concho` (25 mm) | Surface hardware |

### Surface marks and leather tooling

- **Surface marks (7 kinds)**: `stamp` (maker's mark), `tooling` (area pattern: `floral`, `geometric`, `basketweave`, `border`, `pebble`), `emboss`, `engrave`, `paint` (CSS colour), `text`, and `perforate` (staggered hole grid, pattern `"spacing/diameter"` in mm, e.g. `6/2`).
- **Leather tooling strokes**:
  - **5 stroke kinds**: `cut` (swivel knife), `line` (stamp walked along a path), `fill` (closed area filled with a stamp), `stamp` (single impressions), `letters` (alphabet stamps).
  - **11 tools**: `swivelKnife`, `beveler`, `backgrounder`, `pearShader`, `seeder`, `camouflage`, `veiner`, `muleFoot`, `basketweave`, `border`, `letter`.
  - **9 ready-made designs**: `border`, `basketweave`, `floral`, `corner`, `checkerboard`, `diamond`, `monogram`, `fawn`, `heart`. Tooling prints as guide lines on templates and renders as bump-mapped impressions in 3D.

## Pattern checker and 3D diagnostics

### Pattern checker (`Check pattern`)

Runs 19 automated design-rule checks across 26 issue codes grouped into **Problems**, **Worth a look** (warnings), and **Tips**. Most issues include a one-click **Fix it** action:

- **Geometry & references**: invalid/degenerate/self-crossing outlines (`outline`), missing or zero-thickness materials (`material`), broken join references (`joinRef`), unknown hardware IDs (`hardwareKind`).
- **Seams & stitching**: one-sided stitching (`seamStitching`), mismatched seam lengths or hole counts (`seamLength`, with automatic seam-matching fix), patch larger than target panel (`ontoFace`), unjoined stitched edges (`unjoinedStitching`), narrow stitch margins (`stitchMargin`), non-standard pricking iron pitch vs `[2.7, 3.0, 3.38, 3.85, 4.0]` mm (`pitch`), high pitch spread on short runs (`pitchSpread`), crowded non-adjacent stitch holes (`crowdedStitches`).
- **Holes & hardware**: holes or caps too close to or outside edges (`holeEdge`), overlapping holes (`holeOverlap`), overlapping hardware caps (`hardwareOverlap`), holes/caps intersecting stitch lines (`holeStitch`), mismatched snap sizes (`snapSize`), misaligned fastener pairs across folds or 3D arrangement (`fastenerAlign`), straps missing a buckle tongue slot (`buckleSlot`).
- **Folds, stacks & thickness**: pocket folds with zero contents (`foldContents`), holes/hardware placed on a fold (`foldHole`), unpartnered stitch holes inside a bend (`foldStitch`), nested identical folds (`nestedFold`), sharp thickness steps without skiving (`thicknessStep`), thick seam stacks exceeding machine/lacing/hand limits (`stackThickness`) or paired with thin thread (`stackThread`), turned seams on thick unskived leather (`turnedSeam`, `turnAllowance`).
- **Layout & material**: pieces outside typical hide/roll sizes (`hideSize`), strap grain off-axis (`grain`), pieces far from origin (`layoutFar`), overlapping cut outlines (`layoutOverlap`), excessive print page spread (`layoutSpread`).

### Test in 3D (`sim_diagnose`)

Runs an isolated 3D simulation (default 4 seconds) without disturbing the live viewport and reports up to 11 structural/assembly issues: `seamOpen`, `hardwareApart`, `seamOverload`, `panelOverload`, `overstretched`, `buckled`, `intersecting`, `hardwareAlone`, `notStanding`, `tipped`, and `unstable`.

## Built-in template library (52 templates)

| Category | Count | Template IDs |
|---|---|---|
| **Start** | 1 | `blank` (Blank project) |
| **Wallets** | 9 | `card-wallet`, `card-sleeve`, `card-holder`, `front-pocket-wallet`, `snap-card-holder`, `bifold`, `trifold`, `long-wallet`, `coin-pouch` |
| **Bags** | 5 | `tote`, `boxed-tote`, `messenger`, `bucket`, `zip-pouch` |
| **Covers** | 6 | `journal-cover` (A5), `passport-cover`, `field-notes`, `a6-journal`, `checkbook-cover`, `a4-folio` |
| **Cases** | 6 | `phone-sleeve`, `glasses-case`, `pen-sleeve`, `earbud-case`, `tablet-sleeve` (11 in), `laptop-sleeve` (13 in) |
| **Outdoor** | 3 | `knife-sheath` (welted), `axe-mask`, `belt-pouch` |
| **Small goods** | 6 | `key-fob`, `pouch-holder`, `key-case` (6 hooks), `cable-tie`, `luggage-tag`, `bookmark` |
| **Home** | 9 | `coaster`, `drink-sleeve`, `bottle-carrier`, `plant-hanger`, `valet-tray`, `mouse-pad`, `desk-mat`, `tool-roll`, `apron` |
| **Straps** | 7 | `belt`, `watch-strap` (20 mm), `dog-collar`, `guitar-strap`, `camera-strap`, `wrist-cuff`, `hat-band` |
