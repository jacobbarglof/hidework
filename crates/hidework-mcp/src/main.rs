//! hidework-mcp: a Model Context Protocol server (stdio, JSON-RPC 2.0) for the Hidework app.
//!
//! It finds the running app through `~/.hidework/control.json`, starting Hidework if needed, and
//! forwards each tool call or resource read to the app's loopback control channel. Tools that
//! change the pattern return a screenshot of the result unless `screenshot: false` is passed.

mod tools;

use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{BufRead, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

const PROTOCOL: &str = "2025-06-18";
const SUPPORTED_PROTOCOLS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];

fn cached_tools() -> &'static Vec<Value> {
    static TOOLS: OnceLock<Vec<Value>> = OnceLock::new();
    TOOLS.get_or_init(tools::list)
}

fn tool_names() -> &'static HashSet<String> {
    static NAMES: OnceLock<HashSet<String>> = OnceLock::new();
    NAMES.get_or_init(|| cached_tools().iter().filter_map(|t| t["name"].as_str().map(str::to_string)).collect())
}

fn discovery_path() -> PathBuf {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).unwrap_or_default();
    PathBuf::from(home).join(".hidework").join("control.json")
}

struct Endpoint {
    port: u16,
    token: String,
}

fn endpoint() -> Option<Endpoint> {
    let v: Value = serde_json::from_slice(&std::fs::read(discovery_path()).ok()?).ok()?;
    Some(Endpoint { port: v["port"].as_u64()? as u16, token: v["token"].as_str()?.to_string() })
}

fn post(ep: &Endpoint, body: &Value, timeout: Duration) -> Result<Value, String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], ep.port));
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(3)).map_err(|e| e.to_string())?;
    s.set_read_timeout(Some(timeout)).ok();
    s.set_write_timeout(Some(Duration::from_secs(10))).ok();
    let bytes = serde_json::to_vec(body).unwrap();
    write!(
        s,
        "POST /rpc HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nX-Hidework-Token: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        ep.token,
        bytes.len()
    )
    .map_err(|e| e.to_string())?;
    s.write_all(&bytes).map_err(|e| e.to_string())?;
    let mut resp = Vec::new();
    s.read_to_end(&mut resp).map_err(|e| e.to_string())?;
    let split = resp.windows(4).position(|w| w == b"\r\n\r\n").ok_or("bad response")?;
    let head = std::str::from_utf8(&resp[..split]).unwrap_or("");
    let status_code = head.lines().next().and_then(|l| l.split_whitespace().nth(1)).and_then(|c| c.parse::<u16>().ok()).unwrap_or(0);
    let parsed: Value = serde_json::from_slice(&resp[split + 4..]).map_err(|e| e.to_string())?;
    if !(200..300).contains(&status_code) {
        let msg = parsed["error"].as_str().unwrap_or("control channel error");
        return Err(format!("HTTP {status_code}: {msg}"));
    }
    Ok(parsed)
}

fn ping_app() -> Option<(Endpoint, bool)> {
    let ep = endpoint()?;
    let reply = post(&ep, &json!({"method": "ping"}), Duration::from_secs(3)).ok()?;
    if reply["ok"].as_bool() != Some(true) {
        return None;
    }
    let ready = reply["result"]["ready"].as_bool().unwrap_or(true);
    Some((ep, ready))
}

fn app_executable() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("HIDEWORK_APP") {
        return Some(PathBuf::from(p));
    }
    let me = std::env::current_exe().ok()?;
    let dir = me.parent()?;
    let name = if cfg!(windows) { "hidework.exe" } else { "hidework" };
    let candidate = dir.join(name);
    candidate.exists().then_some(candidate)
}

fn ensure_app() -> Result<Endpoint, String> {
    if let Some((ep, true)) = ping_app() {
        return Ok(ep);
    }
    if ping_app().is_none() {
        let exe = app_executable().ok_or("Hidework is not running and its executable was not found next to hidework-mcp. Start Hidework, or set HIDEWORK_APP to its path.")?;
        std::process::Command::new(&exe).spawn().map_err(|e| format!("Could not start {}: {e}", exe.display()))?;
    }
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(30) {
        std::thread::sleep(Duration::from_millis(250));
        if let Some((ep, true)) = ping_app() {
            return Ok(ep);
        }
    }
    Err("Started Hidework but its interface did not become ready within 30 seconds.".into())
}

fn call_tool(name: &str, args: Value) -> Value {
    let result = (|| -> Result<Value, String> {
        if name == "launch_app" {
            ensure_app()?;
            return Ok(json!({"ok": true, "result": {"running": true}}));
        }
        let ep = ensure_app()?;
        post(&ep, &json!({"method": name, "params": args}), Duration::from_secs(180))
    })();
    match result {
        Err(e) => json!({"content": [{"type": "text", "text": e}], "isError": true}),
        Ok(reply) => {
            let mut content = Vec::new();
            let ok = reply["ok"].as_bool().unwrap_or(false);
            if ok {
                let r = &reply["result"];
                if !r.is_null() {
                    content.push(json!({"type": "text", "text": serde_json::to_string_pretty(r).unwrap_or_default()}));
                }
            } else {
                content.push(json!({"type": "text", "text": reply["error"].as_str().unwrap_or("The app reported an error.")}));
            }
            if let Some(img) = reply["image"].as_str() {
                if !img.is_empty() {
                    let mime = reply["imageMime"].as_str().unwrap_or("image/png");
                    content.push(json!({"type": "image", "data": img, "mimeType": mime}));
                }
            }
            if content.is_empty() {
                content.push(json!({"type": "text", "text": "Done."}));
            }
            json!({"content": content, "isError": !ok})
        }
    }
}

fn read_resource(uri: &str) -> Result<Value, (i32, String)> {
    let (method, params) = match uri {
        "hidework://project" => ("get_state", json!({"includeProject": true, "screenshot": false})),
        "hidework://catalogue" => ("list_catalogue", json!({"screenshot": false})),
        "hidework://templates" => ("list_templates", json!({"screenshot": false})),
        "hidework://bom" => ("bill_of_materials", json!({"screenshot": false})),
        _ => return Err((-32602, format!("Unknown resource URI: {uri}"))),
    };
    let ep = ensure_app().map_err(|e| (-32000, e))?;
    let reply = post(&ep, &json!({"method": method, "params": params}), Duration::from_secs(60)).map_err(|e| (-32000, e))?;
    if reply["ok"].as_bool() != Some(true) {
        return Err((-32000, reply["error"].as_str().unwrap_or("Resource read failed.").to_string()));
    }
    let text = serde_json::to_string_pretty(&reply["result"]).unwrap_or_default();
    Ok(json!({
        "contents": [{
            "uri": uri,
            "mimeType": "application/json",
            "text": text,
        }]
    }))
}

fn write_reply(out: &Arc<Mutex<std::io::Stdout>>, id: Value, mut body: Value) {
    body["jsonrpc"] = json!("2.0");
    body["id"] = id;
    if let Ok(mut guard) = out.lock() {
        let _ = writeln!(guard, "{body}");
        let _ = guard.flush();
    }
}

fn negotiate_protocol(requested: Option<&str>) -> &'static str {
    if let Some(req) = requested {
        if let Some(&matched) = SUPPORTED_PROTOCOLS.iter().find(|&&p| p == req) {
            return matched;
        }
    }
    PROTOCOL
}

fn main() {
    let stdin = std::io::stdin();
    let out = Arc::new(Mutex::new(std::io::stdout()));
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            write_reply(&out, Value::Null, json!({"error": {"code": -32700, "message": "parse error"}}));
            continue;
        };
        let Some(id) = msg.get("id").cloned() else { continue }; // notification
        if id.is_null() {
            write_reply(&out, Value::Null, json!({"error": {"code": -32600, "message": "Request id must not be null"}}));
            continue;
        }
        let method = msg["method"].as_str().unwrap_or("").to_string();
        match method.as_str() {
            "initialize" => {
                let version = negotiate_protocol(msg["params"]["protocolVersion"].as_str());
                write_reply(
                    &out,
                    id,
                    json!({"result": {
                        "protocolVersion": version,
                        "capabilities": {
                            "tools": {"listChanged": false},
                            "resources": {"subscribe": false, "listChanged": false}
                        },
                        "serverInfo": {"name": "hidework", "version": env!("CARGO_PKG_VERSION")},
                        "instructions": tools::INSTRUCTIONS,
                    }}),
                );
            }
            "ping" => write_reply(&out, id, json!({"result": {}})),
            "tools/list" => write_reply(&out, id, json!({"result": {"tools": cached_tools()}})),
            "resources/list" => write_reply(&out, id, json!({"result": {"resources": tools::resources()}})),
            "resources/read" => {
                let uri = msg["params"]["uri"].as_str().unwrap_or("").to_string();
                let out_c = out.clone();
                std::thread::spawn(move || {
                    let reply = match read_resource(&uri) {
                        Ok(res) => json!({"result": res}),
                        Err((code, message)) => json!({"error": {"code": code, "message": message}}),
                    };
                    write_reply(&out_c, id, reply);
                });
            }
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or("").to_string();
                if tool_names().contains(&name) {
                    let args = msg["params"]["arguments"].clone();
                    let out_c = out.clone();
                    // Run tool calls off the stdin reader thread so ping heartbeats stay responsive.
                    std::thread::spawn(move || {
                        let res = call_tool(&name, args);
                        write_reply(&out_c, id, json!({"result": res}));
                    });
                } else {
                    write_reply(&out, id, json!({"error": {"code": -32602, "message": format!("Unknown tool {name}")}}));
                }
            }
            _ => write_reply(&out, id, json!({"error": {"code": -32601, "message": format!("Method not found: {method}")}})),
        }
    }
}
