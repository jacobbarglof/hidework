//! The tool catalogue and MCP resources. Every tool except `launch_app` is forwarded to the app
//! under the same name.

use serde_json::{json, Value};

pub const INSTRUCTIONS: &str = "Hidework designs leather goods patterns (wallets, bags, journal covers, belts) and prints \
true-scale templates. Units are millimetres; piece coordinates are local to the piece with y pointing down, and a piece's \
position places it on the sheet. Edge i runs from vertex i to vertex i+1. Start with get_state (or get_piece for one piece) \
to see edge lengths, stitch hole counts, tooling and seam checks. Tools that change the pattern return a screenshot \
automatically unless screenshot:false is passed; for multi-step builds, use batch to run multiple operations in one undo \
step with one final screenshot. Fold positions are in design coordinates (before fold allowance). Seams (joins) pair edges \
that sew together and report whether stitch lengths and hole counts match. check_pattern flags problems with machine-readable \
fixAction objects that apply_fix can execute directly. run_drape simulates how a piece hangs in different leathers and \
thicknesses (1 oz = 1/64 inch = 0.397 mm); simulate, sim_pin, sim_weight, sim_object, sim_fit, sim_pull, sim_let_go and sim_props drive the live \
3D window to check how the finished item hangs and what it can carry. import_pattern and trace_pattern bring in SVG/DXF/PDF \
or traced photos; hide_presets, nest_on_hide and cost_project handle hide layout and pricing; export writes print PDFs, SVG, \
laser SVG/DXF, or a 3D-printable STL stencil.";

#[derive(Clone, Copy)]
struct Hints {
    read_only: bool,
    destructive: bool,
    idempotent: bool,
    with_shot: bool,
}

const READ: Hints = Hints { read_only: true, destructive: false, idempotent: true, with_shot: true };
const MUT: Hints = Hints { read_only: false, destructive: false, idempotent: false, with_shot: true };
const MUT_IDEM: Hints = Hints { read_only: false, destructive: false, idempotent: true, with_shot: true };
const DESTR: Hints = Hints { read_only: false, destructive: true, idempotent: false, with_shot: true };

fn tool_h(name: &str, description: &str, props: Value, required: &[&str], h: Hints) -> Value {
    let mut props = props;
    if h.with_shot {
        if let Some(map) = props.as_object_mut() {
            map.insert(
                "screenshot".into(),
                json!({"type": "boolean", "description": "Return a screenshot after the call (default true for mutating tools, false for read-only)."}),
            );
        }
    }
    json!({
        "name": name,
        "description": description,
        "inputSchema": {"type": "object", "properties": props, "required": required},
        "annotations": {
            "readOnlyHint": h.read_only,
            "destructiveHint": h.destructive,
            "idempotentHint": h.idempotent,
            "openWorldHint": false
        }
    })
}

fn point() -> Value {
    json!({"type": "object", "properties": {"x": {"type": "number"}, "y": {"type": "number"}}, "required": ["x", "y"]})
}

fn edge_ref() -> Value {
    json!({"type": "object", "properties": {
        "pieceId": {"type": "string"},
        "edges": {"type": "array", "items": {"type": "integer"}, "description": "Edge indices (0-based), contiguous"}
    }, "required": ["pieceId", "edges"]})
}

pub fn resources() -> Vec<Value> {
    vec![
        json!({"uri": "hidework://project", "name": "Current project", "description": "Summary and full JSON of the currently open Hidework project.", "mimeType": "application/json"}),
        json!({"uri": "hidework://catalogue", "name": "Craft catalogue", "description": "All stitch types, threads/laces, seam constructions, adhesives, edge finishes and hardware.", "mimeType": "application/json"}),
        json!({"uri": "hidework://templates", "name": "Starter templates", "description": "All 52 built-in Hidework pattern templates.", "mimeType": "application/json"}),
        json!({"uri": "hidework://bom", "name": "Bill of materials", "description": "Hide area, cost, seam length, thread/lace estimate, glue and hardware counts for the open project.", "mimeType": "application/json"}),
    ]
}

const CONSTRUCTIONS: &[&str] = &["edgeToEdge", "turned", "lapped", "butt", "welted", "piped", "bound", "zipper"];
const GLUES: &[&str] = &["none", "contactCement", "waterContact", "pva", "tape"];
const STITCHES: &[&str] = &["saddle", "lockstitch", "running", "backstitch", "cross", "baseball", "whip", "blanket", "laceWhip", "laceSingleLoop", "laceDoubleLoop", "laceCross"];
const FINISHES: &[&str] = &["raw", "burnished", "painted", "turned", "bound"];
const FACES: &[&str] = &["flat", "front", "back", "left", "right", "bottom", "top", "wrapSides", "wrapAround", "backFlap", "handleFront", "handleBack", "strapSides"];
const MARKS: &[&str] = &["stamp", "tooling", "emboss", "engrave", "paint", "text", "perforate"];
const MAT_KINDS: &[&str] = &["leather", "waxedCanvas", "other"];
const TOOLING_TOOLS: &[&str] = &["swivelKnife", "beveler", "backgrounder", "pearShader", "seeder", "camouflage", "veiner", "muleFoot", "basketweave", "border", "letter"];
const BODY_PARTS: &[&str] = &["none", "head", "neck", "chest", "back", "waist", "hips", "leftShoulder", "rightShoulder", "leftUpperArm", "rightUpperArm", "leftForearm", "rightForearm", "leftThigh", "rightThigh", "leftShin", "rightShin"];
const CARRY: &[&str] = &["beside", "shoulder", "across"];
const OBJECT_PRESETS: &[&str] = &["card", "cards", "phone", "keys", "notebook", "tablet", "bottle", "apple", "kilo"];

pub fn list() -> Vec<Value> {
    vec![
        tool_h("launch_app", "Start the Hidework app if it is not running (other tools do this automatically).", json!({}), &[], Hints { read_only: false, destructive: false, idempotent: true, with_shot: false }),
        tool_h(
            "get_state",
            "The open project summary: pieces with vertices, edges (length, stitch length, hole count, cubic handles, turn allowance), folds, holes, hardware, marks, tooling, seams with match results, materials with bending length, selection, file path and print page count.",
            json!({"includeProject": {"type": "boolean", "description": "Also return the full project JSON"}}),
            &[],
            READ,
        ),
        tool_h(
            "get_piece",
            "Compact inspection of a single piece: vertices, edges (length, stitch length, hole count, cubic handles, skive, finish, turnMm), folds, holes, hardware, marks, tooling strokes, 3D placement and connected seams.",
            json!({"pieceId": {"type": "string"}}),
            &["pieceId"],
            READ,
        ),
        tool_h(
            "screenshot",
            "Capture the 2D pattern window, the 3D window, or the fabric-test bench as an image.",
            json!({
                "view": {"type": "string", "enum": ["pattern", "3d", "fabric"]},
                "fit": {"type": "boolean", "description": "Fit the 2D or 3D view first"},
                "format": {"type": "string", "enum": ["png", "jpeg"], "description": "Image format (default png; jpeg is much smaller for vision tokens)"},
                "maxSize": {"type": "integer", "description": "Maximum longest-side pixels (default 1200, min 64, max 2048)"}
            }),
            &[],
            Hints { read_only: true, destructive: false, idempotent: true, with_shot: false },
        ),
        tool_h("list_templates", "Starter projects available for new_project.", json!({}), &[], READ),
        tool_h("new_project", "Start a new project from a template id (list_templates gives all 52, e.g. blank, card-wallet, bifold, belt, journal-cover, tote, messenger). Discards unsaved changes.", json!({"template": {"type": "string"}}), &["template"], DESTR),
        tool_h("open_project", "Open a .hidework file.", json!({"path": {"type": "string"}}), &["path"], DESTR),
        tool_h("save_project", "Save the project (to its current file, or to a .hidework path).", json!({"path": {"type": "string"}}), &[], MUT_IDEM),
        tool_h("set_project", "Replace the whole project with the given JSON (same shape as get_state includeProject).", json!({"project": {"type": "object"}}), &["project"], DESTR),
        tool_h(
            "batch",
            "Execute multiple tool calls in order as a single undoable transaction with one final recompute and at most one screenshot. Rolls back cleanly if any operation fails.",
            json!({
                "ops": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "tool": {"type": "string", "description": "Tool name (cannot be batch or launch_app)"},
                            "params": {"type": "object", "description": "Arguments for that tool"}
                        },
                        "required": ["tool"]
                    }
                }
            }),
            &["ops"],
            MUT,
        ),
        tool_h(
            "add_piece",
            "Add a piece. shape rect or rounded uses width/height/radius; oval uses width/height; circle uses width (across); slot (both ends round) and strap_end (end round or point, the far end) use width/height; polygon uses vertices (straight edges); mirror_half uses vertices for one half, starting and ending on the vertical centre line through the first vertex, and mirrors it so both sides match. x/y is the top-left corner (for mirror_half, an offset added to the vertices).",
            json!({
                "shape": {"type": "string", "enum": ["rect", "rounded", "oval", "circle", "slot", "strap_end", "polygon", "mirror_half"]},
                "end": {"type": "string", "enum": ["round", "point"]},
                "name": {"type": "string"}, "width": {"type": "number"}, "height": {"type": "number"}, "radius": {"type": "number"},
                "vertices": {"type": "array", "items": point()},
                "x": {"type": "number"}, "y": {"type": "number"}, "materialId": {"type": "string"},
                "stitchAll": {"type": "boolean"}
            }),
            &["shape"],
            MUT,
        ),
        tool_h(
            "update_piece",
            "Change a piece's properties. Stitch settings: stitchKind (see list_catalogue), stitchMarginMm (edge to stitch line), pitchMm (pricking iron or lacing chisel spacing), holeMm (hole size, or slit length = lace width for lacing), rows (1-4) and rowGapMm.",
            json!({
                "pieceId": {"type": "string"}, "name": {"type": "string"}, "materialId": {"type": "string"}, "cutCount": {"type": "integer"},
                "seamAllowanceMm": {"type": "number"}, "grainDeg": {"type": "number"}, "notes": {"type": "string"},
                "x": {"type": "number"}, "y": {"type": "number"},
                "stitchMarginMm": {"type": "number"}, "pitchMm": {"type": "number"}, "holeMm": {"type": "number"},
                "stitchKind": {"type": "string", "enum": STITCHES},
                "rows": {"type": "integer"}, "rowGapMm": {"type": "number"}
            }),
            &["pieceId"],
            MUT_IDEM,
        ),
        tool_h("delete_piece", "Remove a piece and its seams.", json!({"pieceId": {"type": "string"}}), &["pieceId"], DESTR),
        tool_h(
            "transform_piece",
            "duplicate, mirror_x (flip left-right), mirror_y (flip top-bottom), rotate_cw or rotate_ccw (90 degrees).",
            json!({"pieceId": {"type": "string"}, "op": {"type": "string", "enum": ["duplicate", "mirror_x", "mirror_y", "rotate_cw", "rotate_ccw"]}}),
            &["pieceId", "op"],
            MUT,
        ),
        tool_h(
            "edit_vertex",
            "move vertex index to (x, y); insert a vertex on edge index near (x, y); or delete vertex index.",
            json!({"pieceId": {"type": "string"}, "op": {"type": "string", "enum": ["move", "insert", "delete"]}, "index": {"type": "integer"}, "x": {"type": "number"}, "y": {"type": "number"}}),
            &["pieceId", "op", "index"],
            MUT,
        ),
        tool_h(
            "set_edge",
            "Change one or more edges: stitched, curved (true makes a cubic curve; c1/c2 set its control points), skiveMm (skive zone width, 0 for none), finish (raw, burnished, painted, turned = folded edge with a turn allowance turnMm, bound), crease (decorative crease line).",
            json!({
                "pieceId": {"type": "string"}, "index": {"type": "integer"}, "indices": {"type": "array", "items": {"type": "integer"}},
                "stitched": {"type": "boolean"}, "curved": {"type": "boolean"}, "c1": point(), "c2": point(), "skiveMm": {"type": "number"},
                "finish": {"type": "string", "enum": FINISHES}, "turnMm": {"type": "number"}, "crease": {"type": "boolean"}
            }),
            &["pieceId"],
            MUT_IDEM,
        ),
        tool_h(
            "add_fold",
            "Add a 180-degree fold. orientation horizontal (y = position) or vertical (x = position). contentsMm is what sits inside when closed (cards, layers); the pattern gains pi*(contents+thickness)/2.",
            json!({"pieceId": {"type": "string"}, "orientation": {"type": "string", "enum": ["horizontal", "vertical"]}, "position": {"type": "number"}, "contentsMm": {"type": "number"}}),
            &["pieceId", "orientation", "position"],
            MUT,
        ),
        tool_h(
            "update_fold",
            "Change a fold's orientation, position or contents.",
            json!({"pieceId": {"type": "string"}, "foldId": {"type": "string"}, "orientation": {"type": "string", "enum": ["horizontal", "vertical"]}, "position": {"type": "number"}, "contentsMm": {"type": "number"}}),
            &["pieceId", "foldId"],
            MUT_IDEM,
        ),
        tool_h(
            "add_hole",
            "Punch a hole at (x, y) in design coordinates. lengthMm greater than diameterMm makes an oblong slot at angleDeg.",
            json!({"pieceId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "diameterMm": {"type": "number"}, "label": {"type": "string"}, "lengthMm": {"type": "number"}, "angleDeg": {"type": "number"}}),
            &["pieceId", "x", "y"],
            MUT,
        ),
        tool_h(
            "update_hole",
            "Change a punched hole or slot.",
            json!({"pieceId": {"type": "string"}, "holeId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "diameterMm": {"type": "number"}, "label": {"type": "string"}, "lengthMm": {"type": "number"}, "angleDeg": {"type": "number"}}),
            &["pieceId", "holeId"],
            MUT_IDEM,
        ),
        tool_h(
            "add_join",
            "Declare that edges a and b join; the seam check compares their stitch lengths and hole counts. Give b.edges [] to sew a onto the face of piece b (patch pocket, tab).",
            json!({
                "a": edge_ref(), "b": edge_ref(),
                "construction": {"type": "string", "enum": CONSTRUCTIONS},
                "glue": {"type": "string", "enum": GLUES},
                "glueWidthMm": {"type": "number"}, "insertMaterialId": {"type": "string"}, "insertMm": {"type": "number"}
            }),
            &["a", "b"],
            MUT,
        ),
        tool_h(
            "update_join",
            "Change a seam's construction, glue, glue band width, or welt/piping/binding insert.",
            json!({
                "joinId": {"type": "string"},
                "construction": {"type": "string", "enum": CONSTRUCTIONS},
                "glue": {"type": "string", "enum": GLUES},
                "glueWidthMm": {"type": "number"}, "insertMaterialId": {"type": "string"}, "insertMm": {"type": "number"}
            }),
            &["joinId"],
            MUT_IDEM,
        ),
        tool_h("list_catalogue", "Stitch types, threads and laces, seam constructions, glues, edge finishes and hardware (ids, sizes, weights, strengths).", json!({}), &[], READ),
        tool_h(
            "add_hardware",
            "Set hardware into a piece at (x, y) design coordinates (kind from list_catalogue). throughPieceId puts the matching half on another arranged piece at the same 3D point in one undo step.",
            json!({"pieceId": {"type": "string"}, "kind": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "angleDeg": {"type": "number"}, "sizeMm": {"type": "number"}, "label": {"type": "string"}, "throughPieceId": {"type": "string"}}),
            &["pieceId", "kind", "x", "y"],
            MUT,
        ),
        tool_h(
            "update_hardware",
            "Move or change set hardware (validates kind against list_catalogue).",
            json!({"pieceId": {"type": "string"}, "hardwareId": {"type": "string"}, "kind": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "angleDeg": {"type": "number"}, "sizeMm": {"type": "number"}, "label": {"type": "string"}}),
            &["pieceId", "hardwareId"],
            MUT_IDEM,
        ),
        tool_h(
            "add_mark",
            "Add surface work centred at (x, y): stamp, tooling (pattern floral|geometric|basketweave|border|pebble), emboss, engrave, paint (pattern = CSS colour), text, perforate (pattern 'spacing/diameter' mm, e.g. 6/2).",
            json!({"pieceId": {"type": "string"}, "kind": {"type": "string", "enum": MARKS}, "x": {"type": "number"}, "y": {"type": "number"}, "width": {"type": "number"}, "height": {"type": "number"}, "angleDeg": {"type": "number"}, "text": {"type": "string"}, "pattern": {"type": "string"}}),
            &["pieceId", "kind", "x", "y"],
            MUT,
        ),
        tool_h(
            "update_mark",
            "Move, resize or change surface work.",
            json!({"pieceId": {"type": "string"}, "markId": {"type": "string"}, "kind": {"type": "string", "enum": MARKS}, "x": {"type": "number"}, "y": {"type": "number"}, "width": {"type": "number"}, "height": {"type": "number"}, "angleDeg": {"type": "number"}, "text": {"type": "string"}, "pattern": {"type": "string"}}),
            &["pieceId", "markId"],
            MUT_IDEM,
        ),
        tool_h(
            "make_bag",
            "Build a complete bag, replacing the project: every piece with matching seams, rivets through both layers, closure, pocket and feet, arranged in 3D.",
            json!({
                "style": {"type": "string", "enum": ["tote", "boxedTote", "messenger", "bucket", "zipPouch"]},
                "name": {"type": "string"},
                "widthMm": {"type": "number"}, "heightMm": {"type": "number"}, "depthMm": {"type": "number"}, "cornerMm": {"type": "number"},
                "leather": {"type": "string"}, "thicknessMm": {"type": "number"},
                "construction": {"type": "string", "enum": CONSTRUCTIONS},
                "glue": {"type": "string", "enum": GLUES},
                "stitch": {"type": "string", "enum": STITCHES},
                "carry": {"type": "string", "enum": ["none", "handles", "shoulder", "both"]},
                "handleLengthMm": {"type": "number"}, "handleWidthMm": {"type": "number"}, "strapLengthMm": {"type": "number"}, "strapWidthMm": {"type": "number"},
                "closure": {"type": "string", "enum": ["none", "magnetic", "turnLock", "snap"]},
                "flapMm": {"type": "number"}, "pocket": {"type": "boolean"}, "feet": {"type": "boolean"},
                "edge": {"type": "string", "enum": FINISHES}, "threadColor": {"type": "string"}
            }),
            &["style"],
            DESTR,
        ),
        tool_h(
            "arrange_piece",
            "Place a piece in 3D on the bag form (like CLO arrangement points). offsetX/offsetY shift it (y down); layerMm moves it out from the form (negative inside, for linings); spanMm and tabMm shape handles and straps.",
            json!({"pieceId": {"type": "string"}, "face": {"type": "string", "enum": FACES}, "offsetX": {"type": "number"}, "offsetY": {"type": "number"}, "layerMm": {"type": "number"}, "spanMm": {"type": "number"}, "tabMm": {"type": "number"}}),
            &["pieceId", "face"],
            MUT_IDEM,
        ),
        tool_h(
            "set_form",
            "Size of the bag form pieces are arranged on: the finished bag along its stitch lines (widthMm, depthMm, heightMm), cornerMm for rounded bottom corners, round for an oval plan.",
            json!({"widthMm": {"type": "number"}, "depthMm": {"type": "number"}, "heightMm": {"type": "number"}, "cornerMm": {"type": "number"}, "round": {"type": "boolean"}}),
            &[],
            MUT_IDEM,
        ),
        tool_h(
            "set_thread",
            "Choose the thread or lace (id from list_catalogue), its colour (CSS), and the 3D hardware finish (brass, nickel, gunmetal, copper, black).",
            json!({"thread": {"type": "string"}, "color": {"type": "string"}, "hardwareFinish": {"type": "string", "enum": ["brass", "nickel", "gunmetal", "copper", "black"]}}),
            &[],
            MUT_IDEM,
        ),
        tool_h(
            "add_laminate",
            "Glue two pieces face to face (lining, stiffener, doubled strap). Arrange both on the same face so they meet in 3D.",
            json!({"a": {"type": "string"}, "b": {"type": "string"}, "glue": {"type": "string", "enum": GLUES}}),
            &["a", "b"],
            MUT,
        ),
        tool_h(
            "round_corner",
            "Round a straight corner (vertex index) to radiusMm, like a corner punch. Seams on later edges are renumbered.",
            json!({"pieceId": {"type": "string"}, "vertex": {"type": "integer"}, "radiusMm": {"type": "number"}}),
            &["pieceId", "vertex"],
            MUT,
        ),
        tool_h(
            "add_dart",
            "Cut a V dart into a straight edge at fraction 'at' along it (widthMm across, depthMm deep) and join its two sides.",
            json!({"pieceId": {"type": "string"}, "edge": {"type": "integer"}, "at": {"type": "number"}, "widthMm": {"type": "number"}, "depthMm": {"type": "number"}}),
            &["pieceId", "edge"],
            MUT,
        ),
        tool_h(
            "run_command",
            "Run a typed command exactly as in Hidework's Rhino-style command line, e.g. \"Rectangle 80 50\", \"Strap 600 25\", \"View 3d\", \"Snap on\", \"Grid 5\", \"Units in\". With no text, lists every command id.",
            json!({"text": {"type": "string"}}),
            &[],
            MUT,
        ),
        tool_h(
            "check_pattern",
            "Run the pattern checker: plain-English problems, warnings and tips, each with a fix and usually a machine-readable fixAction (pass it to apply_fix).",
            json!({}),
            &[],
            READ,
        ),
        tool_h(
            "apply_fix",
            "Apply a machine-readable fixAction object returned by check_pattern (undoable).",
            json!({"fixAction": {"type": "object", "description": "The fixAction object from a check_pattern issue."}}),
            &["fixAction"],
            MUT,
        ),
        tool_h(
            "test_in_3d",
            "Sew the pattern up in 3D for a few seconds (separately from the live view) and report what goes wrong: seams left open, stitches or panels overloaded, layers passing through each other, overstretched or buckled leather, hardware that misses, a bag that will not stand or tips.",
            json!({"seconds": {"type": "number", "description": "Seconds to simulate (default 4, at most 30)."}}),
            &[],
            READ,
        ),
        tool_h(
            "sim_pull",
            "Grab the leather in the 3D simulation at a pattern point (pieceId + x + y), a world point (world [x,y,z] mm), or a vertex index, and pull it toward target [x,y,z] mm. wholePiece moves the whole piece.",
            json!({
                "vertex": {"type": "integer"},
                "pieceId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"},
                "world": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3},
                "target": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3},
                "radiusMm": {"type": "number"}, "wholePiece": {"type": "boolean"},
                "frames": {"type": "integer"}, "release": {"type": "boolean"},
                "hold": {"type": "boolean", "description": "Leave the leather held there, to build up a pose. sim_let_go releases it."}
            }),
            &["target"],
            MUT,
        ),
        tool_h(
            "select_pieces",
            "Select one or more pieces (the first is the main one), like Shift+click.",
            json!({"pieceIds": {"type": "array", "items": {"type": "string"}}}),
            &["pieceIds"],
            MUT_IDEM,
        ),
        tool_h(
            "clipboard",
            "Copy, cut or paste pieces (with their holes, hardware, marks, tooling and the seams between them). Optionally select pieceIds first.",
            json!({"op": {"type": "string", "enum": ["copy", "cut", "paste"]}, "pieceIds": {"type": "array", "items": {"type": "string"}}}),
            &["op"],
            MUT,
        ),
        tool_h(
            "merge_pieces",
            "Merge pieces into one: along the seam between them, or as one outline where they overlap or touch.",
            json!({"pieceIds": {"type": "array", "items": {"type": "string"}}}),
            &[],
            MUT,
        ),
        tool_h(
            "arrange_selection",
            "Align or space out selected pieces.",
            json!({"pieceIds": {"type": "array", "items": {"type": "string"}}, "align": {"type": "string", "enum": ["left", "centre", "right", "top", "middle", "bottom"]}, "distribute": {"type": "string", "enum": ["x", "y"]}}),
            &[],
            MUT,
        ),
        tool_h(
            "set_layout",
            "Show only the 3D window, only the pattern, or both.",
            json!({"layout": {"type": "string", "enum": ["3d", "pattern", "both"]}}),
            &["layout"],
            MUT_IDEM,
        ),
        tool_h(
            "set_snap",
            "Turn grid snap on or off for the 2D pattern, optionally setting the grid size in mm.",
            json!({"on": {"type": "boolean"}, "gridMm": {"type": "number"}}),
            &[],
            MUT_IDEM,
        ),
        tool_h(
            "add_tooling_design",
            "Add a ready-made leather tooling design to a piece: border, basketweave, floral, corner, checkerboard, diamond, monogram (text = initials), fawn (spots are hearts) or heart. at is the centre in piece mm; sizeMm 0 fits the piece.",
            json!({
                "pieceId": {"type": "string"},
                "design": {"type": "string", "enum": ["border", "basketweave", "floral", "corner", "checkerboard", "diamond", "monogram", "fawn", "heart"]},
                "at": {"type": "object", "properties": {"x": {"type": "number"}, "y": {"type": "number"}}},
                "sizeMm": {"type": "number"}, "insetMm": {"type": "number"}, "text": {"type": "string"},
                "tool": {"type": "string", "enum": TOOLING_TOOLS}
            }),
            &["pieceId", "design"],
            MUT,
        ),
        tool_h(
            "page_count",
            "How many pages the printed template takes, packed onto the fewest pages and as drawn.",
            json!({"page": {"type": "string", "enum": ["letter", "a4"]}}),
            &[],
            READ,
        ),
        tool_h(
            "look_from",
            "Turn the 3D camera to look from a direction (x, y, z toward the camera; z up, front is -y), like clicking the ViewCube.",
            json!({"x": {"type": "number"}, "y": {"type": "number"}, "z": {"type": "number"}}),
            &[],
            MUT_IDEM,
        ),
        tool_h(
            "delete_item",
            "Delete a fold, hole, hardware, mark, tooling stroke, join, laminate or unused material by id.",
            json!({"kind": {"type": "string", "enum": ["fold", "hole", "hardware", "mark", "tooling", "join", "laminate", "material"]}, "pieceId": {"type": "string"}, "id": {"type": "string"}}),
            &["kind", "id"],
            DESTR,
        ),
        tool_h(
            "add_strap",
            "Generate a strap or belt along +x: buckle end at x=0, tip at x=length.",
            json!({
                "name": {"type": "string"}, "lengthMm": {"type": "number"}, "widthMm": {"type": "number"},
                "tip": {"type": "string", "enum": ["round", "point", "square"]},
                "holes": {"type": "integer"}, "holeSpacingMm": {"type": "number"}, "firstHoleMm": {"type": "number"}, "holeMm": {"type": "number"},
                "buckleEnd": {"type": "boolean"}, "buckleFoldMm": {"type": "number"}, "tongueSlotMm": {"type": "number"}, "rivetMm": {"type": "number"},
                "stitched": {"type": "boolean"}, "materialId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}
            }),
            &[],
            MUT,
        ),
        tool_h(
            "add_gusset",
            "Make a gusset strip as long as the stitch line along the given edges of a piece, and join it to them.",
            json!({"pieceId": {"type": "string"}, "edges": {"type": "array", "items": {"type": "integer"}}, "widthMm": {"type": "number"}}),
            &["pieceId", "edges", "widthMm"],
            MUT,
        ),
        tool_h("add_lining", "Make a lining or reinforcement piece inset inside a piece's outline.", json!({"pieceId": {"type": "string"}, "insetMm": {"type": "number"}}), &["pieceId"], MUT),
        tool_h("list_material_presets", "Built-in leather and canvas presets with physics (starting estimates).", json!({}), &[], READ),
        tool_h(
            "add_material",
            "Add a material, from a preset id or custom. Thickness by thicknessMm or oz.",
            json!({"preset": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string", "enum": MAT_KINDS}, "thicknessMm": {"type": "number"}, "oz": {"type": "number"}, "costPerSqft": {"type": "number"}}),
            &[],
            MUT,
        ),
        tool_h(
            "update_material",
            "Change a material: name, kind, thickness, cost, or physics.",
            json!({
                "materialId": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string", "enum": MAT_KINDS}, "thicknessMm": {"type": "number"}, "oz": {"type": "number"}, "costPerSqft": {"type": "number"},
                "densityKgM3": {"type": "number"}, "bendingModulusMpa": {"type": "number"}, "tensileModulusMpa": {"type": "number"},
                "anisotropy": {"type": "number"}, "biasStiffness": {"type": "number"}, "friction": {"type": "number"}
            }),
            &["materialId"],
            MUT_IDEM,
        ),
        tool_h(
            "calibrate_material",
            "Set a material's bending stiffness from a cantilever strip test: the overhang (mm) at which a strip's tip droops to a 41.5 degree line.",
            json!({"materialId": {"type": "string"}, "overhangMm": {"type": "number"}}),
            &["materialId", "overhangMm"],
            MUT_IDEM,
        ),
        tool_h("bill_of_materials", "Hide area per material (with waste), cost, seam length, thread estimate, stitch holes and hardware.", json!({"wastePct": {"type": "number"}}), &[], READ),
        tool_h(
            "import_pattern",
            "Import a vector pattern file (SVG, ASCII DXF, or PDF) at true scale and add its pieces to the current project.",
            json!({
                "path": {"type": "string"},
                "units": {"type": "string", "enum": ["auto", "mm", "in", "cm", "pt"]},
                "materialId": {"type": "string"}
            }),
            &["path"],
            MUT,
        ),
        tool_h(
            "trace_pattern",
            "Trace a PNG or JPEG photograph/scan of a paper pattern and add its pieces to the current project. Provide two-point ruler scale (p1, p2, distanceMm) or four paper corners (corners + paper letter|a4).",
            json!({
                "path": {"type": "string"},
                "p1": point(), "p2": point(), "distanceMm": {"type": "number"},
                "corners": {"type": "array", "items": point(), "minItems": 4, "maxItems": 4},
                "paper": {"type": "string", "enum": ["letter", "a4"]},
                "threshold": {"type": "integer", "description": "Optional darkness threshold 0..255"},
                "materialId": {"type": "string"}
            }),
            &["path"],
            MUT,
        ),
        tool_h("hide_presets", "List the 10 built-in hide and leather panel presets for nesting.", json!({}), &[], READ),
        tool_h(
            "nest_on_hide",
            "Nest the open project's pieces onto a leather hide preset (from hide_presets) or custom hide object, avoiding flaws and respecting grain/backbone rules.",
            json!({
                "presetId": {"type": "string", "description": "Hide preset id (e.g. side, double-shoulder, goat, panel-12x24)"},
                "hide": {"type": "object", "description": "Optional full Hide object overriding presetId"},
                "spacingMm": {"type": "number"}, "edgeMarginMm": {"type": "number"},
                "grain": {"type": "string", "enum": ["all", "long", "none"]},
                "sets": {"type": "integer", "description": "0 = pack as many sets as fit; N = pack N sets"},
                "timeMs": {"type": "integer", "description": "Time budget in ms (default 1500)"},
                "includeSvg": {"type": "boolean", "description": "Include raw cutting-sheet SVG in the response (default false)"}
            }),
            &[],
            READ,
        ),
        tool_h(
            "cost_project",
            "Calculate full material, hardware, labour, overhead, wholesale and retail pricing for the open project.",
            json!({"prices": {"type": "object", "description": "Optional Prices overrides (currency, hourlyRate, leatherPrice, overheadPct, wholesaleX, retailX, etc.)"}}),
            &[],
            READ,
        ),
        tool_h(
            "run_drape",
            "Fabric test bench (like CLO's Fabric Kit): compare how a piece drapes in one or more materials/thicknesses and show it in 3D.",
            json!({
                "pieceId": {"type": "string"},
                "scene": {"type": "object", "properties": {
                    "type": {"type": "string", "enum": ["cantilever", "pedestal", "hang"]},
                    "side": {"type": "string", "enum": ["left", "right", "top", "bottom"]},
                    "overhangMm": {"type": "number"}, "radiusMm": {"type": "number"}
                }, "required": ["type"]},
                "variants": {"type": "array", "items": {"type": "object", "properties": {
                    "materialId": {"type": "string"}, "preset": {"type": "string"}, "oz": {"type": "number"}, "thicknessMm": {"type": "number"}, "label": {"type": "string"}
                }}},
                "seconds": {"type": "number"}
            }),
            &["pieceId"],
            MUT,
        ),
        tool_h(
            "export",
            "Write output files. pdf (tiled print, page letter|a4, layout fewestPages|asDrawn), svg (one true-scale sheet), laser_svg (red cut, blue score, black engrave, kerf-compensated), dxf (layers CUT/HOLES/SCORE/TEXT), stl (3D-printable stencil plate with stitch holes through).",
            json!({
                "format": {"type": "string", "enum": ["pdf", "svg", "laser_svg", "dxf", "stl"]}, "path": {"type": "string"},
                "page": {"type": "string", "enum": ["letter", "a4"]},
                "layout": {"type": "string", "enum": ["fewestPages", "asDrawn"]},
                "kerfMm": {"type": "number"}, "stitchHoleMm": {"type": "number"},
                "plateMm": {"type": "number"}, "pieces": {"type": "array", "items": {"type": "string"}}
            }),
            &["format", "path"],
            MUT_IDEM,
        ),
        tool_h(
            "select",
            "Select something in the app.",
            json!({"kind": {"type": "string", "enum": ["none", "piece", "edge", "vertex", "hole", "fold", "hardware", "mark", "tooling", "join", "material"]}, "pieceId": {"type": "string"}, "index": {"type": "integer"}, "id": {"type": "string"}}),
            &["kind"],
            MUT_IDEM,
        ),
        tool_h(
            "view",
            "Fit views, zoom the 2D window, set the 3D camera (front, back, top, side, iso), choose which window later screenshots show (pattern or 3d), or close the fabric test.",
            json!({"op": {"type": "string", "enum": ["fit", "zoom_in", "zoom_out", "pattern", "3d", "front", "back", "top", "side", "iso", "close_fabric_test"]}}),
            &["op"],
            MUT_IDEM,
        ),
        tool_h(
            "simulate",
            "Run the live 3D simulation (CLO-style) for some seconds (up to 30 s): pieces are folded (foldAngleDeg, default 180), sewn along their seams, fastened at coinciding rivet/snap holes, and settle under gravity with any pins, weights, objects and props.",
            json!({"seconds": {"type": "number"}, "foldAngleDeg": {"type": "number"}, "reset": {"type": "boolean"}, "rebuild": {"type": "boolean"}, "stressMap": {"type": "boolean"}}),
            &[],
            MUT,
        ),
        tool_h(
            "sim_pin",
            "Pin the leather in 3D at a pattern point (pieceId, x, y in pattern mm) or a world point (world [x,y,z] mm).",
            json!({"pieceId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "world": {"type": "array", "items": {"type": "number"}}, "id": {"type": "string"}}),
            &[],
            MUT,
        ),
        tool_h(
            "sim_weight",
            "Hang a weight (grams) from the leather at a pattern point or world point.",
            json!({"pieceId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}, "world": {"type": "array", "items": {"type": "number"}}, "grams": {"type": "number"}, "id": {"type": "string"}}),
            &["grams"],
            MUT,
        ),
        tool_h(
            "sim_object",
            "Drop a rigid object onto or into the piece. preset or custom shape {type: box, size:[x,y,z]} | {type: sphere, radius} | {type: cylinder, radius, height} with grams. world [x,y,z] mm sets where (default: above the middle). Then call simulate.",
            json!({"id": {"type": "string"}, "preset": {"type": "string", "enum": OBJECT_PRESETS}, "shape": {"type": "object"}, "grams": {"type": "number"}, "name": {"type": "string"}, "world": {"type": "array", "items": {"type": "number"}}}),
            &[],
            MUT,
        ),
        tool_h(
            "sim_fit",
            "Put something inside the sewn piece and check the fit: a preset, or size [width, length, thickness] in mm (cornerMm for rounded corners). It goes in the pocket it suits best, or the one behind pieceId (x, y in pattern mm). Returns the fit (verdict fits, tight, out or loose; room to spare; how much too thick) and how the piece sits.",
            json!({"preset": {"type": "string", "enum": OBJECT_PRESETS}, "size": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3}, "cornerMm": {"type": "number"}, "name": {"type": "string"}, "pieceId": {"type": "string"}, "x": {"type": "number"}, "y": {"type": "number"}}),
            &[],
            MUT,
        ),
        tool_h(
            "sim_let_go",
            "Let go of every held spot, let the piece settle, and report how it sits: stands, leans, slumps, falls or lies flat, its lean, height, and the angle it tips over at.",
            json!({"seconds": {"type": "number"}}),
            &[],
            MUT,
        ),
        tool_h("sim_remove", "Remove a pin, weight or object from the 3D scene by id.", json!({"id": {"type": "string"}}), &["id"], DESTR),
        tool_h(
            "sim_props",
            "Set the scenery: floor (default), table_edge, pedestal (optional radiusMm), hook_bar, or custom (props list, liftMm). Restarts the simulation.",
            json!({"preset": {"type": "string", "enum": ["floor", "table_edge", "pedestal", "hook_bar", "custom"]}, "radiusMm": {"type": "number"}, "props": {"type": "array", "items": {"type": "object"}}, "liftMm": {"type": "number"}}),
            &["preset"],
            MUT,
        ),
        tool_h(
            "mannequin",
            "Stand a mannequin in the 3D window, or change it: a size to start from, any measurement in mm (girths as a tape reads them), and how it wears a bag with a shoulder strap. Returns the strap lengths this bag needs at waist, hip and thigh, and how what is worn fits. remove takes it away.",
            json!({"size": {"type": "string", "enum": ["women-s", "women-m", "women-l", "men-s", "men-m", "men-l", "child-8"]}, "carry": {"type": "string", "enum": CARRY}, "heightMm": {"type": "number"}, "neckMm": {"type": "number"}, "shoulderMm": {"type": "number", "description": "Across the shoulders"}, "chestMm": {"type": "number"}, "waistMm": {"type": "number"}, "hipsMm": {"type": "number"}, "upperArmMm": {"type": "number"}, "forearmMm": {"type": "number"}, "wristMm": {"type": "number"}, "thighMm": {"type": "number"}, "calfMm": {"type": "number"}, "remove": {"type": "boolean"}}),
            &[],
            MUT_IDEM,
        ),
        tool_h(
            "wear_piece",
            "Put a piece on a part of the mannequin (its x goes round the part, y down it), or take it off with none. Returns how far open or lapped it is.",
            json!({"pieceId": {"type": "string"}, "part": {"type": "string", "enum": BODY_PARTS}}),
            &["pieceId", "part"],
            MUT_IDEM,
        ),
        tool_h(
            "make_fitted_piece",
            "Add a piece cut to fit a part of the mannequin (bracer, greave, belt, collar, breastplate) and put it on. openingMm is the gap left between its closing edges, with lace holes (negative laps them over).",
            json!({"part": {"type": "string", "enum": &BODY_PARTS[1..]}, "lengthMm": {"type": "number", "description": "Along the limb or body (default 180)"}, "openingMm": {"type": "number", "description": "Default 25"}, "material": {"type": "string", "description": "Material id"}}),
            &["part"],
            MUT,
        ),
        tool_h(
            "set_strap_length",
            "Set the length of the bag's shoulder strap and hang the bag on the mannequin by it.",
            json!({"lengthMm": {"type": "number"}, "carry": {"type": "string", "enum": CARRY}}),
            &["lengthMm"],
            MUT_IDEM,
        ),
        tool_h("sim_status", "Current simulation readout: metrics, pins, holds, objects, weights, props, how each object fits and how the piece sits.", json!({}), &[], READ),
        tool_h("history", "Undo or redo.", json!({"op": {"type": "string", "enum": ["undo", "redo"]}, "steps": {"type": "integer"}}), &["op"], MUT),
    ]
}
