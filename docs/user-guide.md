# Hidework User Guide

*Updated 23 December 2026*

Hidework is an open-source desktop application for designing leather goods (wallets, bags, journal covers, belts, straps, cases, and home goods) and thick fabrics such as waxed canvas. It combines a 2D pattern editor, live 3D simulation, craft and hardware catalogues, hide nesting, and true-scale template output.

## Quick start

1. Launch Hidework. On first start, the welcome window asks **"What would you like to make?"**
2. Choose a category (Wallets, Card holders, Bags, Belts and straps, Covers, Cases and sheaths, Small goods, or For the home) and pick one of the 52 built-in patterns, or choose **Start from a blank page**, **Bring in my own pattern**, or **Open a saved project**.
3. Follow the five-step **Your steps** checklist on the left:
   - Choose a pattern
   - Change the size
   - Check my pattern
   - See it in 3D
   - Print
4. Save your work as a `.hidework` file with **Save** (`Ctrl+S`). Hidework also autosaves a recovery copy every minute and when the window is hidden, so you can click **Pick up where you left off** on the welcome screen after an unexpected close.

## Simple mode and All tools mode

Hidework has two interface modes. Switch between them at any time with **Show all tools** / **Simple tools** or from **Help > Text size and colours**.

| Area | Simple mode (default) | All tools mode |
|---|---|---|
| Toolbar | One short row of labelled buttons (New project, Save, Undo, Draw a piece, Change the size, Check my pattern, See it in 3D, Print, Text size, Help) | 5 workspace tabs with compact Fusion-style toolbar groups and pinnable `CAPTION` dropdowns |
| Panels | Library open on the left (Patterns, 6 common Hardware items); Browser open on the right (Pieces, Seams, simplified Property Editor with advanced options under **More options**) | Dockable Library and Browser panels (Library starts collapsed as a thin strip on the left; Browser starts open on the right) |
| 3D controls | **See it in 3D**, then **Pick it up**, **Put it down**, and **Start over**. Suspended slings use **Pull** and **Let go**. | Full simulation controls: drag, pin, hang weights, drop objects, props, stress map, fold angle, and load readout |
| Shortcuts | `Ctrl`, function keys, `Space`, `Delete`, `Esc`, and arrow keys work; single letters start the command line instead of firing tool shortcuts | Full single-key shortcuts, Rhino-style typed command line, `S` command search at the cursor, and radial right-click marking menu |
| Right-click menu | Plain list with large rows | 8-slot radial marking menu with context actions |

### Preview a zippered sling

Open a compatible sling such as Pine 17 and choose **See it in 3D**. Look for **Suspended preview** in the viewport. Drag the pouch and release it to watch it swing. Press `Space` to pause or resume.

In **All tools**, choose **View > Fit** (`0` or `Home`) to see the entire strap. **View > Home view** (`Shift+Home`) returns to a close-up of the pouch and clips.

The zipper stays closed and the padded panels move together. **View > Simulation quality > Detailed** switches to slower, full cloth simulation for individual layers and stress estimates. Choose **Auto** to return to the [suspended preview](simulation-and-physics.md#suspended-preview-for-zippered-slings).

## Display, text size, and themes

Open **Text size and colours** from the toolbar, **View > Text size and colours**, or **Help > Text size and colours**:

- **Text and button size**: 85% to 200% (`Ctrl++` bigger, `Ctrl+-` smaller, `Ctrl+0` reset to 100%). At 145% and above, layouts automatically tighten to keep controls visible on screen. The 2D and 3D canvases remain at native display resolution.
- **Follow the window** (on by default): text, buttons and panels grow in a large window and shrink a little in a small one, on top of the size you chose. In a tall, narrow window the 3D view sits above the pattern. The smallest window is 640 x 480. Choose **Always this size**, or turn off **View > Fit text to window**, to keep one size.
- **Colour themes**:
  - **Leather**: dark brown workspace chrome with warm gold and oxblood accents; parchment background for the 2D pattern sheet.
  - **Light**: dark ink on a light background.
  - **High contrast**: white and yellow controls on black for maximum readability.
- **Welcome on startup**: toggle **"Show this when Hidework starts"** in the welcome screen footer.

## Workbench layout (All tools mode)

### Top bar and menus

- **File**: New project, All patterns in one list, Bring in a pattern (SVG/DXF/PDF/photo), Open, Save, Save as, Print template, Paper size (Letter or A4), Export (PDF, SVG sheet, Laser SVG, DXF, STL stencil), Save an image (3D or 2D PNG), How many can I make? (Hide layout and costing).
- **Edit** (All tools): Undo, Redo, Cut, Copy, Paste, Duplicate, Delete, Select, Select all, Cancel.
- **View** (All tools): Layout (`3D only`, `3D and pattern`, `Pattern only`), Panels, Fit, Home view, Zoom in/out, Orbit, Pan, 3D views (Home, Front, Side, Top, Back), Grid snap, Smart snap, Grid size, Units (`mm` or `in`), Text size, Colours, Simulation quality, Show all tools.
- **Help**: Help guide, Search commands, All commands and shortcuts, Show my steps, What would you like to make?, Text size and colours, Connect an AI agent (MCP).

### Five workspaces

Each workspace group displays up to 6 pinned buttons. Click a group's bottom caption (such as `CREATE` or `MODIFY`) to view every command in that group and pin or unpin commands on the toolbar.

1. **Pattern** (`Pieces`):
   - `Select`: Select, Select all
   - `Create`: Rectangle, Draw freely (Pen), Rounded rectangle, Circle, Oval, Mirror half, Slot shape, Strap end, Strap/Belt, Bag builder, Bring in a pattern, Add to a piece, Cut from a piece, Round piece with side wall (RoundGusset)
   - `Modify`: Change the size, Mirror, Rotate, Round corner, Edge length, Add point, Delete point, Curve/straighten edge, Add dart, Merge pieces
   - `Arrange`: Align, Distribute
   - `Fold`: Fold line, Fold direction
   - `Inspect`: Measure, Check my pattern
2. **Sew** (`Seams`):
   - `Sew`: Sew edges, Seams panel
   - `Stitch`: Stitch type and iron spacing
   - `All seams`: Glue all seams, Edge-to-edge all, Turned all
3. **Hardware & Finish**:
   - `Hardware` sub-tab: Holes (Punch), Hardware, Edge finish, Metal finish (Brass, Nickel, Gunmetal, Copper, Black)
   - `Tooling` sub-tab: Surface marks, Tooling panel (Swivel knife, Beveler, Letters, 11 tools total), Ready-made designs (Border, Basketweave, Floral, Corner, Checkerboard, Diamond, Monogram)
4. **Simulate** (`Physics`):
   - `Simulate`: Simulate (`Space`), Reset, Rebuild 3D
   - `Interact`: Move/pull, Pin, Hang a weight, Drop object, Drop in middle
   - `Display`: Stress map, Show stitches, Fold angle (0 to 180 degrees)
   - `Scene`: Props (Floor, Table edge, Pedestal, Hook bar)
   - `Material`: Fabric test bench, Fabrics panel
5. **Output** (`Print and export`):
   - `Print`: Print template, Paper size
   - `Export`: PDF, SVG sheet, Laser SVG, DXF, STL stencil
   - `Image`: Save 3D image, Save pattern image
   - `Leather`: Hide layout and costing

### Dockable panels and history timeline

- **Library panel**: starter patterns, fabric presets, hardware items, and 3D scene items (props and objects).
- **Browser panel**: Pieces, Fabrics, and Seams tabs above the Property Editor for the current selection.
- **Docking controls**: drag a panel's header to dock left, right, top, or float freely. Click the collapse arrow to fold a panel into an edge strip, drag an inner border to resize, or use the panel header menu (`...` or right-click) to merge both panels into one dock. Press `F6` to collapse or restore all panels, or **View > Panels > Reset panel layout** to restore defaults.
- **History timeline**: shown along the bottom in All tools mode. Click any step chip to jump directly to that undo/redo state, or click the start marker to return to the beginning of the session.

## Finding commands: search, marking menu, and command line

- **Command search (`S`)**: opens a search box at the mouse cursor in All tools mode. Type part of a command name, pick with Up/Down, and press `Enter`. Recently used commands appear first.
- **Right-click menus**: right-click pieces, edges, corners, holes, folds, hardware, empty paper, 3D leather, toolbar buttons, panel headers, browser rows, or property inputs for context actions.
- **Rhino-style command line**: click the command bar at the bottom or start typing any command word while focus is outside a text box.
  - Examples: `Rectangle 80 50`, `Strap 600 25`, `Weight 500`, `Round 8`, `Grid 5`, `Units in`, `View pattern`, `RoundGusset circle 120 40`.
  - Lengths use the project's active units by default, and explicit units or fractions always work (`3 1/2`, `4-1/2"`, `80mm`, `8cm`, `3in`).
  - `Tab` autocompletes, `Up`/`Down` selects a suggestion, `Enter` executes (or repeats the last command on an empty line in All tools mode), `Space` runs commands that take no arguments, and `Esc` cancels.
  - In All tools mode, single-key shortcuts fire immediately, but typing a second letter within 0.55 seconds that continues a command name (such as `re` for `Rectangle` or `ex` for `Export`) automatically reverts the shortcut and switches to the command line.

## Keyboard shortcuts

### File, edit, and navigation (both modes)

| Shortcut | Action |
|---|---|
| `Ctrl+N` | New project (Welcome) |
| `Ctrl+O` | Open `.hidework` project |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save as |
| `Ctrl+P` | Print template (opens system PDF viewer) |
| `Ctrl+E` | Export tiled PDF |
| `Ctrl+Z` | Undo (or remove last point while drawing) |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Redo |
| `Ctrl+X` / `Ctrl+C` / `Ctrl+V` | Cut / Copy / Paste pieces |
| `Ctrl+D` | Duplicate selected piece |
| `Ctrl+A` | Select all pieces |
| `Ctrl+J` | Merge selected pieces |
| `Ctrl+B` | Rebuild 3D model |
| `Delete` / `Backspace` | Delete selection (or undo last point while drawing) |
| `Esc` | Cancel tool, drop draft shape, or close dialog |
| `Arrow keys` / `Shift+Arrows` | Nudge selection 1 mm / 10 mm |
| `F1` / `Shift+F1` | Plain-English Help / All commands and shortcuts |
| `F2` / `Ctrl+1` | 3D window only |
| `F3` / `Ctrl+2` | 3D and 2D side by side |
| `F4` / `Ctrl+3` | 2D pattern window only |
| `F6` | Collapse or expand panels |
| `F9` / `F10` | Toggle Grid snap / Smart snap |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Bigger text / Smaller text / Reset to 100% |

### 2D and 3D mouse controls

- **2D pattern window**: scroll wheel zooms; right-drag or middle-drag pans; `Shift+click` selects multiple pieces; double-click an edge inserts a vertex; drag an edge's midpoint handle bends it into a curve.
- **3D window**: left-drag on leather pulls it (`Shift+drag` moves the entire piece); left-drag empty space or right-drag orbits; middle-drag pans; scroll wheel zooms; click any face, edge, or corner of the ViewCube to snap camera angle.

### All tools single-key and Shift shortcuts

| Shortcut | Action | Shortcut | Action |
|---|---|---|---|
| `V` | Select | `J` | Sew edges |
| `R` | Rectangle | `H` | Punch hole |
| `P` | Draw freely (Pen) | `K` | Set hardware |
| `U` | Rounded rectangle | `E` | Surface work (mark) |
| `C` | Circle | `F` / `Shift+F` | Fold line / Toggle fold direction |
| `Shift+E` | Oval | `M` | Measure tool |
| `Shift+M` | Mirror half | `S` | Search commands at cursor |
| `Shift+U` | Slot shape | `Space` / `Shift+Space` | Simulate (start/pause) / Reset 3D |
| `Shift+N` | Strap end | `G` | Move / pull in 3D |
| `Shift+X` / `Shift+Y` | Mirror / Flip piece | `I` | Pin leather in 3D |
| `Shift+R` | Rotate 90 degrees | `W` | Hang weight in 3D |
| `Shift+C` | Round corner | `O` / `Shift+O` | Drop object / Drop in middle |
| `Shift+L` | Edit edge length/angle | `Shift+S` | Toggle stress map |
| `Shift+A` / `Shift+B` | Add point / Curve edge | `Shift+T` | Toggle 3D stitches |
| `Shift+D` | Cut a V dart | `0` / `Home` | Fit 2D and 3D views |
| `1` / `3` / `7` / `9` | 3D Front / Side / Top / Back | `Shift+Home` | 3D Home (isometric) view |
| `=` / `-` | Zoom in / Zoom out | | |

### Keys while drawing a shape

| Key | Effect |
|---|---|
| `Tab` / `Shift+Tab` | Cycle mode: New piece, Add to piece, Cut from piece |
| Hold `Ctrl` | Temporarily switch New piece to Add to piece |
| Hold `Shift` | Constrain to 15-degree steps (or square/equal aspect) |
| Hold `Alt` | Place freely (temporarily disable snaps) |
| Numbers + `Enter` | Enter exact dimensions (`w` then `h`, `d` for circle, `r<n>` for corner radius, `<len>`, `<len><angle>`, or `<dx>,<dy>`) |
| `Backspace` / `Esc` | Remove last point / Cancel drawing |

## Typed command reference (summary)

Run `Shortcuts` (`Shift+F1`) inside Hidework for the live searchable table of every command, alias, and argument format. Commonly used typed commands include:

- **Drawing and generation**: `Rectangle [w h]`, `RoundedRect [w h r]`, `Circle [d]`, `Oval [w h]`, `Pen [sides size]`, `MirrorHalf`, `SlotShape [l w]`, `StrapEnd [round|point] [l w]`, `Strap [l w]`, `Bag`, `RoundGusset [circle|oval|d|selected] [w [h]] [wall] [all|part] [one|two]`, `AddToPiece`, `CutFromPiece`, `Import`.
- **Editing and layout**: `Size`, `Mirror`, `Flip`, `Rotate [ccw]`, `Duplicate`, `Round [r]`, `EdgeLength [l]`, `EdgeAngle deg`, `AddPoint`, `DeletePoint`, `Curve`, `Dart [w d]`, `Merge`, `Nudge dx dy`, `Align [left|centre|right|top|middle|bottom]`, `Distribute [x|y]`, `Check`.
- **Craft and tooling**: `Sew`, `StitchType`, `GlueAll`, `EdgeToEdge`, `Turned`, `Punch [d]`, `Hardware`, `Surface`, `Tooling [tool|design]`, `Metal [brass|nickel|gunmetal|copper|black]`.
- **3D and view**: `Simulate`, `Reset`, `Rebuild`, `Pull`, `Pin`, `Weight [g]`, `Object [preset]`, `Props [floor|table|pedestal|bar]`, `FoldAngle deg`, `Stress`, `FabricTest`, `Quality [auto|fast|balanced|detailed]`, `View [3d|pattern|both|front|side|top|back|home]`, `Units [mm|in]`, `Snap [on|off]`, `Grid size`, `SmartSnap [on|off]`, `Tools [simple|full]`, `Theme [leather|light|contrast]`, `TextSize [85..200]`.
- **Output**: `Print`, `Paper [letter|a4]`, `Export [pdf|svg|laser|dxf|stl|png3d|png2d]`, `HideLayout`, `Agent`.
