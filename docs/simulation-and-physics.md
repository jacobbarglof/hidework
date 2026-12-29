# 3D Simulation and Material Physics

*Updated 23 December 2026*

Hidework includes two physics environments:

1. **Live 3D simulation** in the main viewport lets you pull, pin, and load an item. Playback speed depends on the project and solver.
2. **Fabric test bench** (**Simulate > Fabric test**), a side-by-side drape lab comparing up to four materials or thicknesses under standardized gravity tests.

## Live 3D simulation

### Suspended preview for zippered slings

**Auto**, **Fast**, and **Balanced** recognize compatible slings by their construction. The front and back must be sewn to an upper zipper band and lower gusset, with both side seams closed, two sewn D-ring tabs, and a single strap with two swivel clasps. Other patterns use the full cloth solver.

In **Suspended preview**, the padded body moves as one flexible volume. The strap hangs over a simulated shoulder support. Drag the pouch, pin a point, or hang a weight to see how it moves. **Fit** (`0` or `Home`) shows the entire strap. **Home view** (`Shift+Home`) frames the pouch and clips.

The zipper follows the bag and stays closed. Dropped objects contact the exterior, so this view cannot test phone insertion. Explicitly select **View > Simulation quality > Detailed** for independent layers, stress, and carrying capacity estimates. Adding scenery or reducing the fold angle below 180° also switches to full cloth. To restore the preview, select **Auto**, use the floor alone, and close the folds.

### From 2D pattern to 3D leather shell

When the 3D window is visible, Hidework meshes each pattern piece into a triangular shell with real thickness:

- **Folds**: flat pieces bend smoothly around their fold lines, using the computed fold allowance as the bend arc length. The mesh runs in straight rows along each fold, so creases stay clean.
- **3D bag arrangement**: pieces assigned a `place` sit around the project's 3D `form` (box or oval plan with optional rounded bottom corners) before simulation starts, similar to CLO3D arrangement points. Available placements:
  - Planar faces: `flat`, `front`, `back`, `left`, `right`, `bottom`, `top`
  - Wrapped bodies and gussets: `wrapSides` (left, bottom, right), `wrapAround` (full tube/bucket), `backFlap` (up back, over top, down front)
  - Arched straps: `handleFront`, `handleBack`, `strapSides`
  - Each placement also supports `offset` (x/y shift), `layerMm` (positive outside the form, negative inside for linings), `spanMm`, and `tabMm`.
- **Seams and fasteners**: joined edges pull together along their stitch lines during a 0.6 s sewing ramp; matching rivets, screws, snaps, magnets, and turn locks clamp rings around their caps; laminates bond faces together.
- **Rings, D-rings and clasps** (`sim/rings.rs`): each hangs on the part of its wire the leather holds (a fold, two layers, a hole near an edge) and swings from it. It stops on the table, on objects, and where its wire would have to pass through the leather.
- **Live editing**: Full cloth carries existing 3D positions to the new mesh by barycentric lookup. A suspended sling rebuilds in its starting pose.

### Interacting in 3D

- **Pull / Move** (`G` or default drag on leather): drag leather with the mouse (12 mm grab radius). It stays where you leave it, marked with a dot. **Let go** releases every hold so the item settles by itself. Hold `Shift` while dragging to pull without leaving a hold. The hand eases off before the leather would tear, and it cannot push leather through the floor.
- **Pin** (`I`): click leather to pin a point in space (like holding a handle or hanging from a hook). Click an existing pin to remove it.
- **Hang a weight** (`W`): attach a load in grams to any point on the leather.
- **Put inside**: place an object in the pocket nearest the point you choose, or in the roomiest one. Hidework reports whether it fits, is tight, sticks out or is too big, and by how much. For a card slot it gives the room between the stitching. Select a pocket first to choose its slot. Presets: `card` (one bank-size card, 85.6 x 54 mm), `cards` (five), `phone`, `keys`, `notebook`, `tablet`, `bottle`, `apple`, and `kilo` (1 kg), or enter another size.
- **Drop objects** (`O`, or `Shift+O` to drop in the middle): drop the same objects onto the item from above.
- **How it sits**: once the item settles, the 3D view says whether it stands, leans, slumps, falls over or lies flat, and how far it can tilt before it tips.
- **Props**: switch scene geometry between `floor` (default), `table_edge`, `pedestal`, and `hook_bar`.
- **Camera & ViewCube**: drag empty space or right-drag to orbit, middle-drag to pan, scroll to zoom, or click the ViewCube faces/edges/corners (`1` Front, `3` Side, `7` Top, `9` Back, `Shift+Home` Home).

### Mannequin

**Mannequin** in the 3D window stands a figure with the measurements you give it (seven sizes to start from, or your own). It is saved with the pattern.

- **Clothing and armor**: *New piece to fit* cuts a bracer, greave, belt, collar, headband, breastplate and so on from the measurements, with lace holes along its opening, and puts it on. Any piece can be put on a part of the body: its width goes round the part and its length down it. The panel says how far each piece is open or laps over, and whether it stands off. A piece made later goes over an earlier one.
- **Bags**: with a shoulder strap, choose how the bag is worn. It then hangs by its own strap, over the shoulder or across the body. The table gives the strap length that puts the middle of the bag at the waist, hip or thigh; click one to set it.

The figure is rigid, with the arms held a little out. A light pressure (350 Pa) stands for the laces or buckles that hold a worn piece on, so it does not show that a loose piece would slide down.

### Stress map and carrying capacity

In full cloth mode the 3D HUD reports total load, peak stitch force against thread breaking strength, peak pin pull against leather tear-out, panel stress, and sag.

- Once at least one point is pinned or hung and a load is present, Hidework estimates a **carrying capacity** using a **safety factor of 2** against stitch and pin tear-out limits.
- **Stress map** (`Shift+S`) colours the leather by utilisation ratio (how close each region is to its estimated strength limit).
- Material strength and stiffness values are **starting estimates** until calibrated against your own leather.

### Solver architecture

The suspended solver (`crates/hidework-core/src/sim/suspended.rs`) advances eight corners of the pouch and two flexible strap spans in four substeps per 1/90 s tick. The render mesh follows those points, avoiding repeated collision checks between the nested lining, padding, and shell.

The full cloth solver (`crates/hidework-core/src/sim.rs`) uses **XPBD** (Extended Position-Based Dynamics) on the CPU:

- **Time step**: 1/90 s frame step divided into **16 substeps** (automatically retrying with up to 64 substeps if a hard drag or stack impact threatens to tear the mesh).
- **Bending**: one calibrated implicit bending solve per piece using a prefactored RCM envelope Cholesky factorization (`bandsolve.rs`), parallelized across pieces with Rayon. This keeps leather stiffness consistent across mesh resolutions and matches the 41.5-degree cantilever benchmark.
- **Contact and self-collision**: broad-phase spatial hashing (`BoxHash`) for point-triangle and edge-edge pairs with remembered normal side, preventing thin layers from tunnelling through each other, plus Coulomb friction against leather, the floor, props, and dynamic rigid objects.
- **Stability guard & sleep**: snapshots the last clean frame, rolls back on excessive stretch or non-finite values, caps velocities, and puts calm meshes to sleep after 30 quiet frames until edited or disturbed.
- **Objects** (`sim/posing.rs`): rigid bodies with rotation, rounded edges and corners. Something put inside starts small and grows to full size in half a second. If the leather stretches too far first, growth stops and the shortfall is reported.
- **Checking every template**: `cargo run --release -p hidework-core --example pose_survey -- 300` reports how each one settles, holds still and recovers from a tug.

### Adaptive simulation quality

**View > Simulation quality** defaults to **Auto**:

| Level | Mesh detail | Pixel density (DPR) | Shadows | Ambient occlusion (GTAO) | Anti-aliasing (SMAA) |
|---|---|---|---|---|---|
| **Fast** | 300 | 1.0x | Off | Off | Off |
| **Balanced** | 550 | 1.25x | 1024 px | Off | On |
| **Detailed** | 900 | 2.0x | 2048 px | On | On |

Auto starts from what this computer managed last time, or from its processor, memory and graphics chip the first time. Then it measures: when the simulation runs below 0.7x real time or drawing falls under 24 frames per second it steps down, and when an item comes to rest with plenty of speed to spare it rebuilds it in finer leather, keeping its pose and anything you hold. Leather and drawing are adjusted separately. A leather level that was too slow for one pattern is not tried on it again, and Auto never uses Detailed leather. What it learned is kept per computer. Fast, Balanced and Detailed stay available as fixed choices.

### Benchmark the Pine 17 sling

From the repository root, run both solvers at resolution 300 for 45 ticks (half a simulated second). The moving grip keeps the simulation active. Check the solver name in each result. The timings exclude mesh construction, communication with the app, and drawing the viewport.

```sh
cargo run --release -p hidework-core --example sim_bench -- crates/hidework-core/tests/fixtures/sling.hidework 300 45 --drag --interactive
cargo run --release -p hidework-core --example sim_bench -- crates/hidework-core/tests/fixtures/sling.hidework 300 45 --drag
```

## Fabric test bench (drape lab)

Open **Simulate > Fabric test** to compare up to **4 materials or thicknesses side by side** on any pattern piece using a separate Projective Dynamics solver (`crates/hidework-core/src/drape.rs`) with Bergou isometric bending:

- **Three standardized scenes**:
  - **Cantilever** (ASTM D1388 style): piece overhangs a table edge; measures droop angle and tip drop. A strip overhanging twice its bending length droops to 41.5 degrees.
  - **Pedestal** (Cusick drape): piece drapes over a round pedestal; measures the projected drape coefficient.
  - **Hang**: piece hangs freely from one edge.
- **Flexural rigidity**: computed as `D = E * t^3 / 12`, where `E` is bending modulus and `t` is thickness. Doubling thickness increases stiffness 8x; 7 oz leather is `(7/3)^3` (about 12.7x) stiffer than 3 oz of the same hide. Grain anisotropy and canvas bias softness are modelled.

### Built-in material presets (12)

One leather ounce (`oz`) equals 1/64 inch (0.396875 mm). All physics values are starting estimates.

| Preset ID | Name | Kind | Default thickness | Density (kg/m^3) | Bending E (MPa) | Tensile E (MPa) |
|---|---|---|---|---|---|---|
| `vegtan-firm` | Veg-tan cowhide, firm | Leather | 6.0 oz (2.38 mm) | 950 | 45.0 | 120 |
| `vegtan-soft` | Veg-tan cowhide, soft temper | Leather | 4.0 oz (1.59 mm) | 900 | 20.0 | 80 |
| `chrome-cow` | Chrome-tan cowhide | Leather | 3.0 oz (1.19 mm) | 850 | 8.0 | 40 |
| `pullup` | Oil-tan pull-up cowhide | Leather | 5.0 oz (1.98 mm) | 900 | 15.0 | 60 |
| `goat-veg` | Veg-tan goatskin | Leather | 2.5 oz (0.99 mm) | 850 | 30.0 | 90 |
| `goat-chrome` | Chrome-tan goatskin (kid) | Leather | 2.0 oz (0.79 mm) | 800 | 6.0 | 45 |
| `deer` | Deerskin | Leather | 3.0 oz (1.19 mm) | 650 | 2.5 | 15 |
| `lamb` | Lambskin | Leather | 1.5 oz (0.60 mm) | 600 | 2.0 | 12 |
| `hair-on-calf` | Hair-on calf or cowhide | Leather | 3.5 oz (1.39 mm) | 850 | 8.0 | 40 |
| `cordovan` | Horse shell (cordovan type) | Leather | 4.5 oz (1.79 mm) | 1050 | 60.0 | 150 |
| `waxed-canvas` | Waxed cotton canvas | WaxedCanvas | 0.80 mm | 750 | 25.0 | 150 |
| `duck-canvas` | Cotton duck canvas (unwaxed) | WaxedCanvas | 0.70 mm | 650 | 10.0 | 120 |

### Calibrating your own leather (strip test)

To replace the estimated bending stiffness with real behaviour from a hide in your shop:

1. Cut a narrow strip of your leather (for example 25 mm wide by 200 to 250 mm long).
2. Slide it over a flat table edge until the tip just touches a 41.5-degree reference line below the edge.
3. Measure the overhanging length in mm.
4. Enter that overhang in the material's **Calibrate** tool (or call `calibrate_material` over MCP). Hidework computes the bending modulus from thickness, density, and the measured overhang.

## Experimental GPU backend (`crates/hidework-gpu`)

`crates/hidework-gpu` contains an experimental WGSL compute-shader port of the XPBD solver built on `wgpu` (DX12, Vulkan, Metal). It is **not wired into the desktop app yet**:

- Currently omits hand dragging, dynamic rigid objects, edge-edge contact, creased-fold rest curvature, and pin bending force readouts.
- On integrated graphics, dispatch overhead makes it slower than the multi-threaded CPU solver at default resolutions, though it overtakes CPU on large high-resolution meshes.
- See [crates/hidework-gpu/README.md](../crates/hidework-gpu/README.md) for benchmark figures and test commands.
