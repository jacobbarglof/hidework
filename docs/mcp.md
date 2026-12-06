# AI Control (MCP Server Reference)

Hidework ships with `hidework-mcp`, a Model Context Protocol (MCP) server over stdio (JSON-RPC 2.0, protocol version `2025-06-18`) exposing **66 tools** for creating, editing, checking, simulating, and exporting leather patterns inside the live desktop app.

Every mutating tool runs through the same frontend edit pipeline as user actions, so every AI edit stays visible in real time and undoable with `Ctrl+Z`.

## How it works

1. When Hidework launches, the Tauri backend (`src-tauri/src/control.rs`) binds a loopback-only HTTP server on `127.0.0.1:0` (random ephemeral port), generates a random session token, and writes `{ "port", "token", "pid", "version" }` to `~/.hidework/control.json` (`%USERPROFILE%\.hidework\control.json` on Windows).
2. `hidework-mcp` reads `~/.hidework/control.json` and sends `POST /rpc` with header `X-Hidework-Token`.
3. If Hidework is not running, `hidework-mcp` automatically starts the sibling `hidework.exe` (or the path in `HIDEWORK_APP`) and waits up to 30 seconds for it to answer.
4. The Tauri backend emits each call to the UI (`ui/src/control.ts`), waits for geometry recomputation, captures a PNG screenshot when requested, and returns the structured JSON result and optional PNG image back over stdio.

## Client setup

Inside Hidework, open **Help > Connect an AI agent (MCP)** (or run command `Agent`) to see the exact path to `hidework-mcp` for your installation.

### Claude Code

```bash
claude mcp add hidework -- "C:\Users\<you>\AppData\Local\Hidework\hidework-mcp.exe"
```

If running from a local source build:

```bash
claude mcp add hidework -- "C:\Programs\Hidework\target\release\hidework-mcp.exe"
```

### Generic MCP JSON configuration (Claude Desktop, Cursor, Codex, etc.)

```json
{
  "mcpServers": {
    "hidework": {
      "command": "C:\\Programs\\Hidework\\target\\release\\hidework-mcp.exe",
      "env": {
        "HIDEWORK_APP": "C:\\Programs\\Hidework\\target\\release\\hidework.exe"
      }
    }
  }
}
```

Set `HIDEWORK_APP` only if `hidework.exe` is not in the same directory as `hidework-mcp.exe`.

## Conventions for agents

- **Units**: all MCP parameters use **millimetres** (`mm`), even when the project UI displays inches. One leather ounce (`oz`) equals `0.396875 mm` (`1/64 in`).
- **Coordinate frames**:
  - **Piece-local design coordinates** (mm, `+x` right, `+y` down, before fold compensation): used by `edit_vertex`, `add_fold`, `add_hole`, `add_hardware`, `add_mark`, `add_tooling_design`, and `sim_pin`/`sim_weight` when using `pieceId + x + y`.
  - **Sheet 2D coordinates** (mm, `+x` right, `+y` down): used by `add_piece` and `update_piece` (`x`, `y`).
  - **3D world coordinates** (mm, `+z` up, front is `-y`): used by `sim_pin`, `sim_weight`, `sim_object` (`world: [x, y, z]`), `sim_pull` (`target: [x, y, z]`), `sim_props`, and `look_from`.
- **Automatic screenshots**: mutating tools return a PNG screenshot (up to 1200 px on the longest side) automatically. Pass `"screenshot": false` on intermediate edits to save tokens and latency, then take one screenshot when finished.
- **Automatic seam telemetry**: 2D pattern-editing tools automatically append `seamsMatching: "<ok>/<total>"` (and `seamProblems` when any seam fails) to their JSON result.
- **Recommended workflow**: call `get_state` first to inspect piece IDs, edge indices (edge `i` connects vertex `i` to `i + 1`), lengths, hole counts, and seam checks; make edits with `screenshot: false`; run `check_pattern` and `test_in_3d` (or `simulate`); then capture a final `screenshot`.

## Tool reference (66 tools)

Required parameters are in **bold**. All tools except `launch_app` and `screenshot` accept optional `screenshot: boolean` (defaults to `false` on read-only tools and `true` on mutating tools).

### App and project lifecycle (7)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `launch_app` | *(none)* | No | Start Hidework if not already running (other tools auto-start too). |
| `get_state` | `includeProject?: bool` | No | Return project summary: materials, pieces, vertices, edges (lengths, stitch lengths, holes), folds, holes, hardware, marks, seams with match checks, selection, file path, print page count, and optional full project JSON. |
| `list_templates` | *(none)* | No | List all 52 built-in templates (`id`, `name`, `category`, `description`). |
| `new_project` | **`template: string`** | 2D | Replace current project with a starter template (discards unsaved changes). |
| `open_project` | **`path: string`** | 2D | Open a `.hidework` file from disk. |
| `save_project` | `path?: string` | No | Save the project to `path` or its current `filePath`. |
| `set_project` | **`project: object`** | 2D | Replace the open project with a full project JSON object. |

### Inspection and reporting (5)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `check_pattern` | *(none)* | No | Run the 19-pass pattern checker; returns `{count, issues}` with plain-English explanations and `fixAction` hints. |
| `test_in_3d` | `seconds?: number` | No | Run an isolated 3D diagnostic simulation (default 4 s, max 30 s) and return `{count, issues}` (open seams, overloads, intersections, tipping, etc.). |
| `bill_of_materials` | `wastePct?: number` | No | Calculate hide area with waste, cost, seam length, thread/lace length, glue grams, stitch holes, and hardware counts. |
| `page_count` | `page?: "letter"\|"a4"` | No | Return `{fewestPages, asDrawn}` print sheet counts. |
| `list_catalogue` | *(none)* | No | Return all built-in stitches, threads/laces, seam constructions, adhesives, edge finishes, and hardware specs. |

### Pieces and geometry (13)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_piece` | **`shape`**, `end?`, `name?`, `width?`, `height?`, `radius?`, `vertices?`, `x?`, `y?`, `materialId?`, `stitchAll?` | 2D | Add a piece (`rect`, `rounded`, `oval`, `circle`, `slot`, `strap_end` with `end: "round"\|"point"`, `polygon`, or `mirror_half`). |
| `update_piece` | **`pieceId`**, `name?`, `materialId?`, `cutCount?`, `seamAllowanceMm?`, `grainDeg?`, `notes?`, `x?`, `y?`, `stitchMarginMm?`, `pitchMm?`, `holeMm?`, `stitchKind?`, `rows?`, `rowGapMm?` | 2D | Update piece metadata, sheet position, or stitch settings (`rows` 1 to 4). |
| `delete_piece` | **`pieceId`** | 2D | Remove a piece along with its seams and laminates. |
| `transform_piece` | **`pieceId`**, **`op`** | 2D | Run `duplicate`, `mirror_x`, `mirror_y`, `rotate_cw`, or `rotate_ccw`. |
| `edit_vertex` | **`pieceId`**, **`op`**, **`index`**, `x?`, `y?` | 2D | `move` vertex `index` to `(x, y)`, `insert` vertex on edge `index`, or `delete` vertex `index`. |
| `set_edge` | **`pieceId`**, `index?`, `indices?`, `stitched?`, `curved?`, `c1?`, `c2?`, `skiveMm?`, `finish?`, `turnMm?`, `crease?` | 2D | Edit one or more edges: toggle stitching, convert to/from cubic Bezier (`c1`, `c2`), set skive width, edge finish (`raw`, `burnished`, `painted`, `turned`, `bound`), turn allowance, or crease line. |
| `round_corner` | **`pieceId`**, **`vertex`**, `radiusMm?` | 2D | Fillet a straight corner (default 8 mm) and renumber affected seams. |
| `add_dart` | **`pieceId`**, **`edge`**, `at?`, `widthMm?`, `depthMm?` | 2D | Cut a V dart on a straight edge (defaults: `at` 0.5, width 20 mm, depth 40 mm) and auto-join its sides. |
| `add_strap` | `name?`, `lengthMm?`, `widthMm?`, `tip?`, `holes?`, `holeSpacingMm?`, `firstHoleMm?`, `holeMm?`, `buckleEnd?`, `buckleFoldMm?`, `tongueSlotMm?`, `rivetMm?`, `stitched?`, `materialId?`, `x?`, `y?` | 2D | Generate a belt or strap along `+x` (`tip`: `round`, `point`, `square`). |
| `add_gusset` | **`pieceId`**, **`edges`**, **`widthMm`** | 2D | Create a gusset strip matching the stitch line of `edges` and join it automatically. |
| `add_lining` | **`pieceId`**, `insetMm?` | 2D | Create an inset lining or reinforcement piece (default 2 mm inset). |
| `merge_pieces` | `pieceIds?` | 2D | Merge selected pieces along a shared seam or overlapping outlines. |
| `arrange_selection` | `pieceIds?`, `align?`, `distribute?` | 2D | Align (`left`, `centre`, `right`, `top`, `middle`, `bottom`) or distribute (`x`, `y`) pieces on the sheet. |

### Folds, holes, seams, and laminates (7)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_fold` | **`pieceId`**, **`orientation`**, **`position`**, `contentsMm?` | 2D | Add a 180-degree `horizontal` or `vertical` fold with fold compensation for `contentsMm`. |
| `update_fold` | **`pieceId`**, **`foldId`**, `orientation?`, `position?`, `contentsMm?` | 2D | Edit an existing fold. |
| `add_hole` | **`pieceId`**, **`x`**, **`y`**, `diameterMm?`, `label?`, `lengthMm?`, `angleDeg?` | 2D | Punch a round hole (default 3 mm) or oblong slot (`lengthMm > diameterMm`). |
| `update_hole` | **`pieceId`**, **`holeId`**, `x?`, `y?`, `diameterMm?`, `label?`, `lengthMm?`, `angleDeg?` | 2D | Edit an existing hole or slot. |
| `add_join` | **`a: {pieceId, edges}`**, **`b: {pieceId, edges}`**, `construction?`, `glue?`, `glueWidthMm?`, `insertMaterialId?`, `insertMm?` | 2D | Join two edge runs (or set `b.edges: []` to sew `a` onto the face of piece `b`). |
| `update_join` | **`joinId`**, `construction?`, `glue?`, `glueWidthMm?`, `insertMaterialId?`, `insertMm?` | 2D | Update a seam's construction, adhesive, glue band, or welt/piping/binding insert. |
| `add_laminate` | **`a`**, **`b`**, `glue?` | 2D | Bond two pieces face to face (default `contactCement`). |

### Hardware, surface marks, and tooling (5)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_hardware` | **`pieceId`**, **`kind`**, **`x`**, **`y`**, `angleDeg?`, `sizeMm?`, `label?`, `throughPieceId?` | 2D | Place hardware from `list_catalogue`. Passing `throughPieceId` places the matching fastener half at the same 3D location on the target piece. |
| `update_hardware` | **`pieceId`**, **`hardwareId`**, `kind?`, `x?`, `y?`, `angleDeg?`, `sizeMm?`, `label?` | 2D | Edit an existing hardware placement. |
| `add_mark` | **`pieceId`**, **`kind`**, **`x`**, **`y`**, `width?`, `height?`, `angleDeg?`, `text?`, `pattern?` | 2D | Add surface work (`stamp`, `tooling`, `emboss`, `engrave`, `paint`, `text`, `perforate`). |
| `update_mark` | **`pieceId`**, **`markId`**, `kind?`, `x?`, `y?`, `width?`, `height?`, `angleDeg?`, `text?`, `pattern?` | 2D | Edit an existing surface mark. |
| `add_tooling_design` | **`pieceId`**, **`design`**, `at?`, `sizeMm?`, `insetMm?`, `text?`, `tool?` | 2D | Generate a ready-made carving/stamping design (`border`, `basketweave`, `floral`, `corner`, `checkerboard`, `diamond`, `monogram`). |

### Materials and thread (5)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `list_material_presets` | *(none)* | No | Return all 11 built-in leather and canvas physics presets with computed `oz`. |
| `add_material` | `preset?`, `name?`, `kind?`, `thicknessMm?`, `oz?`, `costPerSqft?` | 2D | Add a material from a preset ID or custom parameters. |
| `update_material` | **`materialId`**, `name?`, `kind?`, `thicknessMm?`, `oz?`, `costPerSqft?`, `densityKgM3?`, `bendingModulusMpa?`, `tensileModulusMpa?`, `anisotropy?`, `biasStiffness?`, `friction?` | 2D | Edit material metadata, cost, thickness, or physics parameters. |
| `calibrate_material` | **`materialId`**, **`overhangMm`** | 2D | Compute and set bending modulus from a 41.5-degree cantilever strip test overhang. |
| `set_thread` | `thread?`, `color?`, `hardwareFinish?` | 2D | Set thread/lace catalogue ID, CSS thread colour, and 3D hardware metal (`brass`, `nickel`, `gunmetal`, `copper`, `black`). |

### Bag builder and 3D arrangement (3)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `make_bag` | **`style`**, plus optional overrides (`name`, `widthMm`, `heightMm`, `depthMm`, `cornerMm`, `leather`, `thicknessMm`, `construction`, `glue`, `stitch`, `carry`, `handleLengthMm`, `handleWidthMm`, `strapLengthMm`, `strapWidthMm`, `closure`, `flapMm`, `pocket`, `feet`, `edge`, `threadColor`) | 3D | Generate a complete 3D-arranged bag (`tote`, `boxedTote`, `messenger`, `bucket`, `zipPouch`), replacing the project. |
| `arrange_piece` | **`pieceId`**, **`face`**, `offsetX?`, `offsetY?`, `layerMm?`, `spanMm?`, `tabMm?` | 3D | Position a piece on the 3D bag form (`flat`, `front`, `back`, `left`, `right`, `bottom`, `top`, `wrapSides`, `wrapAround`, `backFlap`, `handleFront`, `handleBack`, `strapSides`). |
| `set_form` | `widthMm?`, `depthMm?`, `heightMm?`, `cornerMm?`, `round?` | 3D | Configure the 3D bag form dimensions and shape. |

### 3D simulation and fabric test (9)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `simulate` | `seconds?`, `foldAngleDeg?`, `reset?`, `rebuild?`, `stressMap?` | 3D | Step the live 3D simulation (default 3 s) and return `SimStatus` (load, stitch/pin forces, sag, carrying capacity). |
| `sim_pin` | `pieceId?`, `x?`, `y?`, `world?`, `id?` | 3D | Pin leather at a pattern point or 3D world point `[x, y, z]`. |
| `sim_weight` | **`grams`**, `pieceId?`, `x?`, `y?`, `world?`, `id?` | 3D | Hang a gram weight from a pattern point or 3D world point. |
| `sim_object` | `preset?`, `shape?`, `grams?`, `name?`, `world?` | 3D | Drop a preset (`cards`, `phone`, `keys`, `notebook`, `tablet`, `bottle`, `apple`, `kilo`) or custom rigid body (`box`, `sphere`, `cylinder`). |
| `sim_remove` | **`id`** | 3D | Remove a pin, weight, or object from the 3D scene by ID. |
| `sim_props` | **`preset`**, `radiusMm?`, `props?`, `liftMm?` | 3D | Switch scene props (`floor`, `table_edge`, `pedestal`, `hook_bar`, `custom`) and restart simulation. |
| `sim_pull` | **`vertex`**, **`target`**, `radiusMm?`, `wholePiece?`, `frames?`, `release?` | 3D | Grab a 3D mesh vertex and pull it toward `[x, y, z]` mm (default 60 frames, radius 12 mm). |
| `sim_status` | *(none)* | No | Return current 3D metrics, pins, objects, weights, and props. |
| `run_drape` | **`pieceId`**, `scene?`, `variants?`, `seconds?` | Fabric | Run the Fabric Test bench (`cantilever`, `pedestal`, or `hang`) comparing up to 4 materials/thicknesses. |

### Selection, editing utilities, viewport, and export (12)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `delete_item` | **`kind`**, **`id`**, `pieceId?` | 2D | Delete a `fold`, `hole`, `hardware`, `mark`, `join`, `laminate`, or unused `material`. |
| `select` | **`kind`**, `pieceId?`, `index?`, `id?` | 2D | Select `none`, `piece`, `edge`, `vertex`, `hole`, `fold`, `hardware`, `mark`, or `join`. |
| `select_pieces` | **`pieceIds`** | 2D | Multi-select pieces (first entry is primary). |
| `clipboard` | **`op`**, `pieceIds?` | 2D | `copy`, `cut`, or `paste` pieces (with holes, hardware, marks, tooling, and internal seams). |
| `history` | **`op`**, `steps?` | 2D | `undo` or `redo` `steps` actions (default 1). |
| `screenshot` | `view?`, `fit?` | Always | Capture `pattern`, `3d`, or `fabric` view as PNG. |
| `view` | **`op`** | Current | Run `fit`, `zoom_in`, `zoom_out`, `pattern`, `3d`, `front`, `back`, `top`, `side`, `iso`, or `close_fabric_test`. |
| `look_from` | `x?`, `y?`, `z?` | 3D | Point the 3D camera from direction `(x, y, z)`. |
| `set_layout` | **`layout`** | 2D | Switch workspace layout to `3d`, `pattern`, or `both`. |
| `set_snap` | `on?`, `gridMm?` | 2D | Toggle 2D grid snap and/or set grid size in mm. |
| `run_command` | `text?` | 2D | Run any Rhino-style command-line command (or omit `text` to list all command IDs). |
| `export` | **`format`**, **`path`**, `page?`, `kerfMm?`, `stitchHoleMm?`, `plateMm?`, `pieces?` | No | Export `pdf`, `svg`, `laser_svg`, `dxf`, or `stl` to disk. |
