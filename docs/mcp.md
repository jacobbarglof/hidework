# AI Control (MCP Server Reference)

Hidework ships with `hidework-mcp`, a Model Context Protocol (MCP) server over stdio (JSON-RPC 2.0, supporting protocol versions `2025-06-18`, `2025-03-26`, and `2024-11-05`) exposing **80 tools** and **4 read-only resources** for creating, editing, checking, importing, nesting, costing, simulating, and exporting leather patterns inside the live desktop app.

Every mutating tool runs through the same frontend edit pipeline as user actions, so every AI edit stays visible in real time and undoable with `Ctrl+Z`.

## How it works

1. When Hidework launches, the Tauri backend (`src-tauri/src/control.rs`) binds a loopback-only HTTP server on `127.0.0.1:0` (random ephemeral port), generates a random session token, and atomically writes `{ "port", "token", "pid", "version" }` to `~/.hidework/control.json` (`%USERPROFILE%\.hidework\control.json` on Windows, `0600` permissions on Unix).
2. `hidework-mcp` reads `~/.hidework/control.json`, verifies HTTP 200 and interface readiness via `ping`, and sends `POST /rpc` with header `X-Hidework-Token`.
3. If Hidework is not running, `hidework-mcp` starts the sibling `hidework.exe` (or the path in `HIDEWORK_APP`) and waits up to 30 seconds until the UI finishes loading its initial project.
4. Incoming MCP tool calls run on worker threads so MCP `ping` heartbeats stay responsive during long 3D simulations, while the UI serializes control handlers through a queue so concurrent calls never race.

## Client setup

Inside Hidework, open **Help > Connect an AI agent (MCP)** (or run command `Agent`) to copy the exact command or JSON config for your installation.

### Claude Code

```bash
claude mcp add hidework -- "%LOCALAPPDATA%\Hidework\hidework-mcp.exe"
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
  - **Piece-local design coordinates** (mm, `+x` right, `+y` down, before fold compensation): used by `edit_vertex`, `add_fold`, `add_hole`, `add_hardware`, `add_mark`, `add_tooling_design`, and `sim_pin`/`sim_weight`/`sim_pull` when using `pieceId + x + y`.
  - **Sheet 2D coordinates** (mm, `+x` right, `+y` down): used by `add_piece` and `update_piece` (`x`, `y`).
  - **3D world coordinates** (mm, `+z` up, front is `-y`): used by `sim_pin`, `sim_weight`, `sim_object`, `sim_pull` (`world` / `target`), `sim_props`, and `look_from`.
- **Batching**: use `batch` to run multiple edits atomically in a single undo step with one final recompute and at most one screenshot. If any step fails, the entire batch rolls back cleanly.
- **Screenshots**: mutating tools return a screenshot automatically unless `"screenshot": false` is passed. `screenshot` also accepts `format: "jpeg"` and `maxSize` (64 to 2048 px) to reduce vision token usage.
- **Tool annotations**: every tool advertises MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) so MCP hosts can distinguish read-only queries from project-replacing operations.
- **File extension safety**: `save_project` requires `.hidework` or `.json`; `export` enforces matching extensions (`.pdf`, `.svg`, `.dxf`, `.stl`).
- **Automatic seam telemetry**: 2D pattern-editing tools automatically append `seamsMatching: "<ok>/<total>"` (and `seamProblems` when any seam fails) to their JSON result.

## MCP resources (4)

| URI | MIME type | Description |
|---|---|---|
| `hidework://project` | `application/json` | Full summary and raw project JSON for the open project |
| `hidework://catalogue` | `application/json` | Built-in stitches, threads/laces, constructions, adhesives, edge finishes, and hardware |
| `hidework://templates` | `application/json` | All 52 built-in starter templates |
| `hidework://bom` | `application/json` | Bill of materials for the open project |

## Tool reference (80 tools)

Required parameters are in **bold**. All tools except `launch_app` and `screenshot` accept optional `screenshot: boolean` (defaults to `false` on read-only tools and `true` on mutating tools).

### App, project lifecycle, and batching (9)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `launch_app` | *(none)* | No | Start Hidework if not already running (other tools auto-start too). |
| `get_state` | `includeProject?: bool` | No | Return project summary: materials (with bending length), pieces, vertices, edges (lengths, stitch lengths, holes, cubic handles, turn allowance), folds, holes, hardware, marks, tooling, seams with checks, selection, file path, print page count, and optional full project JSON. |
| `get_piece` | **`pieceId`** | No | Compact inspection of one piece and its connected seams. |
| `list_templates` | *(none)* | No | List all 52 built-in templates (`id`, `name`, `category`, `description`). |
| `new_project` | **`template: string`** | 2D | Replace current project with a starter template (discards unsaved changes). |
| `open_project` | **`path: string`** | 2D | Open a `.hidework` file from disk. |
| `save_project` | `path?: string` | No | Save the project to `path` (`.hidework`/`.json`) or its current `filePath`. |
| `set_project` | **`project: object`** | 2D | Replace the open project cleanly with a full project JSON object. |
| `batch` | **`ops: [{tool, params?}]`** | 2D | Run multiple tool calls as one atomic undo step with one final recompute and optional screenshot. |

### Inspection, checking, hide layout, and costing (8)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `check_pattern` | *(none)* | No | Run the 19-pass pattern checker; returns `{count, issues}` with plain-English explanations and `fixAction` objects. |
| `apply_fix` | **`fixAction: object`** | 2D | Execute a `fixAction` returned by `check_pattern` (undoable) and return remaining issue count. |
| `test_in_3d` | `seconds?: number` | No | Run an isolated 3D diagnostic simulation (default 4 s, max 30 s) and return `{count, issues}`. |
| `bill_of_materials` | `wastePct?: number` | No | Calculate hide area with waste, cost, seam length, thread/lace length, glue grams, stitch holes, and hardware counts. |
| `hide_presets` | *(none)* | No | List all 10 built-in leather hide and panel presets. |
| `nest_on_hide` | `presetId?`, `hide?`, `spacingMm?`, `edgeMarginMm?`, `grain?`, `sets?`, `timeMs?`, `includeSvg?` | No | Nest project pieces onto a hide preset or custom hide, respecting backbone grain and avoiding flaws. |
| `cost_project` | `prices?: object` | No | Calculate full material, hardware, labour, overhead, wholesale, and retail pricing. |
| `page_count` | `page?: "letter"\|"a4"` | No | Return `{fewestPages, asDrawn}` print sheet counts. |
| `list_catalogue` | *(none)* | No | Return all built-in stitches, threads/laces, seam constructions, adhesives, edge finishes, and hardware specs. |

### Import and photo tracing (2)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `import_pattern` | **`path`**, `units?: "auto"\|"mm"\|"in"\|"cm"\|"pt"`, `materialId?` | 2D | Import a true-scale SVG, ASCII DXF, or vector PDF and add its pieces to the current project. |
| `trace_pattern` | **`path`**, `p1?`, `p2?`, `distanceMm?`, `corners?`, `paper?: "letter"\|"a4"`, `threshold?`, `materialId?` | 2D | Trace a PNG/JPEG photo of a paper pattern using two-point ruler scale or four paper corners. |

### Pieces and geometry (13)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_piece` | **`shape`**, `end?`, `name?`, `width?`, `height?`, `radius?`, `vertices?`, `x?`, `y?`, `materialId?`, `stitchAll?` | 2D | Add a piece (`rect`, `rounded`, `oval`, `circle`, `slot`, `strap_end`, `polygon`, `mirror_half`). |
| `update_piece` | **`pieceId`**, `name?`, `materialId?`, `cutCount?`, `seamAllowanceMm?`, `grainDeg?`, `notes?`, `x?`, `y?`, `stitchMarginMm?`, `pitchMm?`, `holeMm?`, `stitchKind?`, `rows?`, `rowGapMm?` | 2D | Update piece metadata, sheet position, or stitch settings (`rows` 1 to 4). |
| `delete_piece` | **`pieceId`** | 2D | Remove a piece along with its seams and laminates. |
| `transform_piece` | **`pieceId`**, **`op`** | 2D | Run `duplicate`, `mirror_x`, `mirror_y`, `rotate_cw`, or `rotate_ccw`. |
| `edit_vertex` | **`pieceId`**, **`op`**, **`index`**, `x?`, `y?` | 2D | `move`, `insert`, or `delete` a vertex. |
| `set_edge` | **`pieceId`**, `index?`, `indices?`, `stitched?`, `curved?`, `c1?`, `c2?`, `skiveMm?`, `finish?`, `turnMm?`, `crease?` | 2D | Edit one or more edges (stitching, cubic curves, skive width, edge finish, turn allowance, crease). |
| `round_corner` | **`pieceId`**, **`vertex`**, `radiusMm?` | 2D | Fillet a straight corner (default 8 mm) and renumber affected seams. |
| `add_dart` | **`pieceId`**, **`edge`**, `at?`, `widthMm?`, `depthMm?` | 2D | Cut a V dart on a straight edge and auto-join its sides. |
| `add_strap` | `name?`, `lengthMm?`, `widthMm?`, `tip?`, `holes?`, `holeSpacingMm?`, `firstHoleMm?`, `holeMm?`, `buckleEnd?`, `buckleFoldMm?`, `tongueSlotMm?`, `rivetMm?`, `stitched?`, `materialId?`, `x?`, `y?` | 2D | Generate a belt or strap along `+x`. |
| `add_gusset` | **`pieceId`**, **`edges`**, **`widthMm`** | 2D | Create a gusset strip matching the stitch line of `edges` and join it automatically. |
| `add_lining` | **`pieceId`**, `insetMm?` | 2D | Create an inset lining or reinforcement piece (default 2 mm inset). |
| `merge_pieces` | `pieceIds?` | 2D | Merge selected pieces along a shared seam or overlapping outlines. |
| `arrange_selection` | `pieceIds?`, `align?`, `distribute?` | 2D | Align or distribute selected pieces on the sheet. |

### Folds, holes, seams, and laminates (7)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_fold` | **`pieceId`**, **`orientation`**, **`position`**, `contentsMm?` | 2D | Add a 180-degree `horizontal` or `vertical` fold with fold compensation for `contentsMm`. |
| `update_fold` | **`pieceId`**, **`foldId`**, `orientation?`, `position?`, `contentsMm?` | 2D | Edit an existing fold. |
| `add_hole` | **`pieceId`**, **`x`**, **`y`**, `diameterMm?`, `label?`, `lengthMm?`, `angleDeg?` | 2D | Punch a round hole or oblong slot. |
| `update_hole` | **`pieceId`**, **`holeId`**, `x?`, `y?`, `diameterMm?`, `label?`, `lengthMm?`, `angleDeg?` | 2D | Edit an existing hole or slot. |
| `add_join` | **`a: {pieceId, edges}`**, **`b: {pieceId, edges}`**, `construction?`, `glue?`, `glueWidthMm?`, `insertMaterialId?`, `insertMm?` | 2D | Join two edge runs (or set `b.edges: []` to sew `a` onto piece `b`'s face). |
| `update_join` | **`joinId`**, `construction?`, `glue?`, `glueWidthMm?`, `insertMaterialId?`, `insertMm?` | 2D | Update seam construction, adhesive, glue band, or insert. |
| `add_laminate` | **`a`**, **`b`**, `glue?` | 2D | Bond two pieces face to face (default `contactCement`). |

### Hardware, surface marks, and tooling (5)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `add_hardware` | **`pieceId`**, **`kind`**, **`x`**, **`y`**, `angleDeg?`, `sizeMm?`, `label?`, `throughPieceId?` | 2D | Place hardware from `list_catalogue`. `throughPieceId` places the matching half in one undo step. |
| `update_hardware` | **`pieceId`**, **`hardwareId`**, `kind?`, `x?`, `y?`, `angleDeg?`, `sizeMm?`, `label?` | 2D | Edit existing hardware (validates `kind`). |
| `add_mark` | **`pieceId`**, **`kind`**, **`x`**, **`y`**, `width?`, `height?`, `angleDeg?`, `text?`, `pattern?` | 2D | Add surface work (`stamp`, `tooling`, `emboss`, `engrave`, `paint`, `text`, `perforate`). |
| `update_mark` | **`pieceId`**, **`markId`**, `kind?`, `x?`, `y?`, `width?`, `height?`, `angleDeg?`, `text?`, `pattern?` | 2D | Edit an existing surface mark. |
| `add_tooling_design` | **`pieceId`**, **`design`**, `at?`, `sizeMm?`, `insetMm?`, `text?`, `tool?` | 2D | Generate a ready-made leather tooling design (`border`, `basketweave`, `floral`, `corner`, `checkerboard`, `diamond`, `monogram`, `fawn`, `heart`). |

### Materials and thread (5)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `list_material_presets` | *(none)* | No | Return all 12 built-in leather and canvas physics presets with computed `oz`. |
| `add_material` | `preset?`, `name?`, `kind?`, `thicknessMm?`, `oz?`, `costPerSqft?` | 2D | Add a material from a preset ID or custom parameters. |
| `update_material` | **`materialId`**, `name?`, `kind?`, `thicknessMm?`, `oz?`, `costPerSqft?`, `densityKgM3?`, `bendingModulusMpa?`, `tensileModulusMpa?`, `anisotropy?`, `biasStiffness?`, `friction?` | 2D | Edit material metadata, cost, thickness, or physics parameters. |
| `calibrate_material` | **`materialId`**, **`overhangMm`** | 2D | Compute and set bending modulus from a 41.5-degree cantilever strip test overhang. |
| `set_thread` | `thread?`, `color?`, `hardwareFinish?` | Current/3D | Set thread/lace catalogue ID, CSS thread colour, and 3D hardware metal (`brass`, `nickel`, `gunmetal`, `copper`, `black`). |

### Bag builder and 3D arrangement (3)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `make_bag` | **`style`**, plus optional overrides | 3D | Generate a complete 3D-arranged bag (`tote`, `boxedTote`, `messenger`, `bucket`, `zipPouch`), replacing the project. |
| `arrange_piece` | **`pieceId`**, **`face`**, `offsetX?`, `offsetY?`, `layerMm?`, `spanMm?`, `tabMm?` | 3D | Position a piece on the 3D bag form. |
| `mannequin` | `size?`, `carry?`, measurements in mm, `remove?` | 3D | Stand a mannequin in the 3D window; returns the strap lengths a bag needs at waist, hip and thigh, and how worn pieces fit. |
| `wear_piece` | **`pieceId`**, **`part`** | 3D | Put a piece on a part of the mannequin, or take it off (`none`). |
| `make_fitted_piece` | **`part`**, `lengthMm?`, `openingMm?`, `material?` | 3D | Add a piece cut to fit a part (bracer, greave, belt, collar, breastplate) and put it on. |
| `set_strap_length` | **`lengthMm`**, `carry?` | 3D | Set the shoulder strap's length and hang the bag on the mannequin by it. |
| `set_form` | `widthMm?`, `depthMm?`, `heightMm?`, `cornerMm?`, `round?` | 3D | Configure the 3D bag form dimensions and shape. |

### 3D simulation and fabric test (9)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `simulate` | `seconds?`, `foldAngleDeg?`, `reset?`, `rebuild?`, `stressMap?` | 3D | Step the live 3D simulation (default 3 s, up to 30 s) and return `SimStatus`. |
| `sim_pin` | `pieceId?`, `x?`, `y?`, `world?`, `id?` | 3D | Pin leather at a pattern point or 3D world point; returns `{pinId, vertex}`. |
| `sim_weight` | **`grams`**, `pieceId?`, `x?`, `y?`, `world?`, `id?` | 3D | Hang a gram weight; returns `{weightId, vertex}`. |
| `sim_object` | `id?`, `preset?`, `shape?`, `grams?`, `name?`, `world?` | 3D | Drop a preset (`cards`, `phone`, `keys`, `notebook`, `tablet`, `bottle`, `apple`, `kilo`) or custom rigid body. |
| `sim_fit` | `preset?`, `size?`, `cornerMm?`, `name?`, `pieceId?`, `x?`, `y?` | 3D | Put something inside and report whether it fits, with the room to spare. |
| `sim_let_go` | `seconds?` | 3D | Release held spots, settle, and report how the piece sits. |
| `sim_remove` | **`id`** | 3D | Remove a pin, weight, or object from the 3D scene by ID. |
| `sim_props` | **`preset`**, `radiusMm?`, `props?`, `liftMm?` | 3D | Switch scene props (`floor`, `table_edge`, `pedestal`, `hook_bar`, `custom`) and restart simulation. |
| `sim_pull` | **`target`**, `pieceId?`, `x?`, `y?`, `world?`, `vertex?`, `radiusMm?`, `wholePiece?`, `frames?`, `release?` | 3D | Grab leather at a pattern point, world point, or vertex index and pull it toward `target` mm. |
| `sim_status` | *(none)* | No | Return current 3D metrics, pins, objects, weights, and props. |
| `run_drape` | **`pieceId`**, `scene?`, `variants?`, `seconds?` | Fabric | Run the Fabric Test bench comparing up to 4 materials/thicknesses (supports custom variant `label`). |

### Selection, editing utilities, viewport, and export (12)

| Tool | Parameters | Default shot | Description |
|---|---|---|---|
| `delete_item` | **`kind`**, **`id`**, `pieceId?` | 2D | Delete a `fold`, `hole`, `hardware`, `mark`, `tooling`, `join`, `laminate`, or unused `material` (errors if not found). |
| `select` | **`kind`**, `pieceId?`, `index?`, `id?` | 2D | Select `none`, `piece`, `edge`, `vertex`, `hole`, `fold`, `hardware`, `mark`, `tooling`, `join`, or `material`. |
| `select_pieces` | **`pieceIds`** | 2D | Multi-select pieces (first entry is primary). |
| `clipboard` | **`op`**, `pieceIds?` | 2D | `copy`, `cut`, or `paste` pieces. |
| `history` | **`op`**, `steps?` | 2D | `undo` or `redo` `steps` actions; returns applied count and remaining stack depths. |
| `screenshot` | `view?`, `fit?`, `format?: "png"\|"jpeg"`, `maxSize?` | Always | Capture `pattern`, `3d`, or `fabric` view as PNG or JPEG. |
| `view` | **`op`** | Current | Run `fit`, `zoom_in`, `zoom_out`, `pattern`, `3d`, `front`, `back`, `top`, `side`, `iso`, or `close_fabric_test`. |
| `look_from` | `x?`, `y?`, `z?` | 3D | Point the 3D camera from direction `(x, y, z)`. |
| `set_layout` | **`layout`** | Active | Switch workspace layout to `3d`, `pattern`, or `both`. |
| `set_snap` | `on?`, `gridMm?` | 2D | Toggle 2D grid snap and/or set grid size in mm. |
| `run_command` | `text?` | 2D | Run any Rhino-style command-line command (or omit `text` to list all command IDs). |
| `export` | **`format`**, **`path`**, `page?`, `layout?: "fewestPages"\|"asDrawn"`, `kerfMm?`, `stitchHoleMm?`, `plateMm?`, `pieces?` | No | Export `pdf`, `svg`, `laser_svg`, `dxf`, or `stl` to disk. |
