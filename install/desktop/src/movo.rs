//! Talks to the movo that runs on this computer.

use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::path::Path;
use std::time::Duration;

/// The answer's number and text. HTTP 1.0, so it comes in one piece and ends when the connection does.
pub fn ask(port: u16, method: &str, path: &str, key: Option<&str>, body: Option<Value>) -> Result<(u16, String), String> {
    let wrong = |_| "movo doesn't answer".to_string();
    let mut to = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), Duration::from_secs(2)).map_err(wrong)?;
    // Looking for a newer version may take as long as the server gives the internet
    to.set_read_timeout(Some(Duration::from_secs(25))).map_err(wrong)?;
    let body = body.map(|b| b.to_string()).unwrap_or_default();
    let key = key.map(|k| format!("X-Movo-Key: {k}\r\n")).unwrap_or_default();
    write!(to, "{method} {path} HTTP/1.0\r\nHost: localhost:{port}\r\nX-Movo: 1\r\n{key}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", body.len()).map_err(wrong)?;
    let mut answer = Vec::new();
    to.take(256 * 1024).read_to_end(&mut answer).map_err(wrong)?;
    let answer = String::from_utf8_lossy(&answer);
    let (head, body) = answer.split_once("\r\n\r\n").ok_or("movo doesn't answer")?;
    let status = head.split(' ').nth(1).and_then(|n| n.parse().ok()).ok_or("movo doesn't answer")?;
    Ok((status, body.to_string()))
}

/// Whether movo itself answers there, and is ready.
pub fn ready(port: u16) -> bool {
    matches!(ask(port, "GET", "/live/ready", None, None), Ok((200, body)) if serde_json::from_str::<Value>(&body).is_ok_and(|v| v["ok"] == true))
}

#[derive(Deserialize)]
struct Key {
    port: u16,
    key: String,
}

/// Asks what only the menu may ask. The key is new after every start of the server, so it is read each time.
pub fn tray(run: &Path, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
    let Key { port, key } = std::fs::read(run.join("tray.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or("movo doesn't answer")?;
    let (status, text) = ask(port, method, &format!("/api/tray{path}"), Some(&key), body)?;
    let said: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if status == 200 { Ok(said) } else { Err(said["message"].as_str().unwrap_or("movo doesn't answer").to_string()) }
}

/// What the keeper wrote about how it goes. Null when it can't be read, as for somebody who didn't install movo.
pub fn keeper(run: &Path) -> Value {
    std::fs::read(run.join("keeper.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
}

/// How the menu begins: the state in one word, and what the server says about itself.
pub fn look(run: &Path, port: u16, stopped: bool) -> Value {
    let kept = keeper(run);
    let mine = std::fs::File::open(run.join("tray.json")).is_ok();
    let mut view = json!({ "state": "running", "mine": mine, "port": port, "version": kept["version"], "setupDone": false, "paused": false, "newer": null, "trouble": null });
    if mine {
        if let Ok(Value::Object(said)) = tray(run, "GET", "", None) {
            view.as_object_mut().unwrap().extend(said);
            return view;
        }
    }
    view["state"] = match kept["state"].as_str() {
        _ if stopped => "stopped",
        Some(word @ ("starting" | "updating" | "port" | "stopped")) => word,
        _ if ready(port) => "running",
        _ => "away",
    }
    .into();
    view
}

/// This computer's address at home. Nothing is sent: the system only says which way it would go.
pub fn at_home() -> String {
    UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).and_then(|s| s.connect(("192.0.2.1", 9)).and_then(|()| s.local_addr())).map(|a| a.ip().to_string()).unwrap_or_else(|_| "localhost".into())
}
