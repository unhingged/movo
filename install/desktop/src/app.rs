//! The windows, and what their pages may ask for.

use crate::ground::{said, Ground, Os, Place};
use crate::link::{self, Reply};
use crate::{movo, Face};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::image::Image;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const WINDOW: &str = "movo";

struct Now {
    ground: Ground,
    face: Face,
    payload: Option<PathBuf>,
    reply: Reply,
    /// While it installs, the window can't be closed.
    busy: AtomicBool,
    port: Mutex<u16>,
    closed: Mutex<Option<Instant>>,
    asks: AtomicBool,
}

impl Now {
    fn place(&self) -> Option<Place> {
        self.ground.installed()
    }

    fn view(&self) -> Value {
        let Some(place) = self.place() else { return json!({ "state": "stopped", "mine": false, "port": self.ground.port, "boot": false }) };
        let mut view = movo::look(&place.run(), place.port(), false);
        if view["state"] != "running" && self.ground.stopped() {
            view["state"] = "stopped".into();
        }
        view["boot"] = self.ground.boots().into();
        view
    }

    /// Asks the server, and gives back the whole menu.
    fn tray(&self, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
        movo::tray(&self.place().ok_or("movo isn't on this computer any more")?.run(), method, path, body)
    }
}

/// Starts the part with the rights, and hands what it says to the page.
fn work(app: AppHandle, job: Vec<String>) {
    std::thread::spawn(move || {
        let now = app.state::<Now>();
        now.busy.store(true, Ordering::SeqCst);
        let mut words: Vec<&str> = job.iter().map(String::as_str).collect();
        let payload = now.payload.as_ref().map(|p| p.to_string_lossy().into_owned());
        words.extend(payload.iter().flat_map(|p| ["--payload", p]));
        link::work(&now.ground, &words, &now.reply, |said| {
            if let Some(port) = said["done"].as_u64().filter(|n| *n > 0) {
                *now.port.lock().unwrap() = port as u16;
                start_menu(&now.ground);
            }
            let _ = app.emit("work", said);
        });
        now.busy.store(false, Ordering::SeqCst);
    });
}

/// The menu starts as the person who sits here, not as the administrator who said yes.
fn start_menu(ground: &Ground) {
    let Some(place) = ground.installed() else { return };
    if ground.pretend.is_some() {
        return;
    }
    let _ = match ground.os {
        Os::Windows => std::process::Command::new(&place.app).arg("--hidden").spawn().map(drop),
        Os::Mac => std::process::Command::new("/usr/bin/open").args(["-n", "-g"]).arg(&place.app).args(["--args", "--hidden"]).status().map(drop),
    };
}

/// Work that waits for something else, away from the thread that draws.
async fn away<T: Send + 'static>(app: AppHandle, what: impl FnOnce(&Now) -> T + Send + 'static) -> T {
    tauri::async_runtime::spawn_blocking(move || what(&app.state::<Now>())).await.expect("it comes back")
}

#[tauri::command]
fn start(now: State<Now>) -> Value {
    let (w, old) = (now.ground.os == Os::Windows, now.place());
    match now.face {
        Face::Setup => {
            // A movo that is here already stays where it is
            let mut choices = now.ground.choices();
            if let Some(old) = &old {
                choices.retain(|(at, _)| *at == old.shown);
            }
            json!({ "face": "setup", "w": w, "dir": choices[0].0, "where": choices, "ip": movo::at_home() })
        }
        Face::Menu => {
            let mut view = now.view();
            view["face"] = "menu".into();
            view["w"] = w.into();
            view
        }
        Face::Gone => json!({ "face": "gone", "w": w, "all": false, "data": old.map(|p| p.data) }),
    }
}

#[tauri::command]
fn install(app: AppHandle, now: State<Now>, dir: String) {
    work(app, vec!["install".into(), dir, now.ground.me(), std::process::id().to_string()]);
}

#[tauri::command]
fn remove(app: AppHandle, all: bool) {
    work(app, vec!["remove".into(), if all { "all" } else { "keep" }.into(), std::process::id().to_string()]);
}

#[tauri::command]
fn port(now: State<Now>, port: u16) {
    now.reply.say(json!({ "port": port }));
}

#[tauri::command]
fn open(app: AppHandle, now: State<Now>) {
    let port = if now.face == Face::Menu { now.place().map_or(now.ground.port, |p| p.port()) } else { *now.port.lock().unwrap() };
    now.ground.open(&format!("http://localhost:{port}"));
    if now.face == Face::Menu { hide(app) } else { app.exit(0) }
}

#[tauri::command]
fn close(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn hide(app: AppHandle) {
    app.state::<Now>().asks.store(false, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.hide();
    }
}

#[tauri::command]
async fn pause(app: AppHandle, on: bool) -> Result<Value, String> {
    away(app, move |now| now.tray("PUT", "/pause", Some(json!({ "on": on })))).await
}

#[tauri::command]
async fn look(app: AppHandle) -> Result<Value, String> {
    away(app, |now| now.tray("POST", "/look", None)).await
}

#[tauri::command]
async fn owner(app: AppHandle) -> Result<Value, String> {
    let said = away(app.clone(), |now| {
        let said = now.tray("POST", "/owner", None)?;
        // It goes to the browser, so only an address of this computer's movo
        let link = said["link"].as_str().filter(|l| l.starts_with("http://localhost:")).ok_or("movo gave no link")?;
        now.ground.open(link);
        Ok(json!({}))
    })
    .await;
    if said.is_ok() {
        hide(app);
    }
    said
}

#[tauri::command]
async fn boot(app: AppHandle, on: bool) -> Result<Value, String> {
    away(app, move |now| {
        let (said, hear) = std::sync::mpsc::channel();
        link::work(&now.ground, &["boot", if on { "on" } else { "off" }], &now.reply, |v| drop(said.send(v)));
        match hear.try_iter().last() {
            Some(v) if v.get("done").is_some() => Ok(json!({ "boot": now.ground.boots() })),
            Some(v) if v.get("refused").is_some() => Err("This needs an administrator's permission".into()),
            v => Err(v.and_then(|v| v["wrong"][1].as_str().map(String::from)).unwrap_or("It didn't work".into())),
        }
    })
    .await
}

/// On Windows whoever is signed in may start the service. macOS asks for an administrator.
#[tauri::command]
async fn wake(app: AppHandle) -> Result<Value, String> {
    away(app, |now| {
        let place = now.place().ok_or("movo isn't on this computer any more")?;
        if now.ground.os == Os::Windows || now.ground.pretend.is_some() {
            now.ground.start(&place)?;
        } else {
            // macOS doesn't start what is turned off, so it is on for a moment
            let mut all = crate::mac::boot(true);
            all.extend(crate::mac::start());
            all.extend(if now.ground.boots() { vec![] } else { crate::mac::boot(false) });
            let line = all.iter().map(|c| c.words.join(" ")).collect::<Vec<_>>().join("; ");
            said(&["/usr/bin/osascript", "-e", &format!("do shell script \"{line}\" with prompt \"movo wants to start its background service.\" with administrator privileges")]).ok_or("This needs an administrator's permission")?;
        }
        let until = Instant::now() + Duration::from_secs(60);
        while Instant::now() < until && !movo::ready(place.port()) && movo::keeper(&place.run())["state"] != "port" {
            std::thread::sleep(Duration::from_millis(400));
        }
        Ok(now.view())
    })
    .await
}

/// The page says how large it is, because only it knows how long its lines are.
#[tauri::command]
fn size(window: WebviewWindow, now: State<Now>, width: f64, height: f64, ask: bool) {
    let _ = window.set_size(LogicalSize::new(width, height));
    if now.face == Face::Menu {
        now.asks.store(ask, Ordering::SeqCst);
        if ask { drop(window.center()) } else { place(&window) }
    } else if !window.is_visible().unwrap_or(true) {
        let _ = window.center();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Under the icon when it is at the top of the screen, and above it when it is at the bottom.
fn place(window: &WebviewWindow) {
    let app = window.app_handle();
    let Some(rect) = app.tray_by_id(WINDOW).and_then(|t| t.rect().ok().flatten()) else { return };
    let (at, icon): (PhysicalPosition<f64>, tauri::PhysicalSize<f64>) = (rect.position.to_physical(1.0), rect.size.to_physical(1.0));
    // Tauri's own search by a point counts in another unit on a Mac
    let on = |m: &tauri::Monitor| at.x >= m.position().x as f64 && at.x < m.position().x as f64 + m.size().width as f64 && at.y >= m.position().y as f64 && at.y < m.position().y as f64 + m.size().height as f64;
    let (Ok(size), Some(screen)) = (window.outer_size(), app.available_monitors().ok().and_then(|all| all.into_iter().find(on))) else { return };
    let (edge, scale) = (screen.position(), screen.scale_factor());
    // The page keeps 24 free around the menu for its shadow
    let free = 24.0 * scale - 6.0;
    let (w, h, wide) = (size.width as f64, size.height as f64, screen.size().width as f64);
    let x = (at.x + icon.width / 2.0 - w / 2.0).clamp(edge.x as f64 - free, (edge.x as f64 + wide - w + free).max(edge.x as f64 - free));
    let top = at.y < edge.y as f64 + screen.size().height as f64 / 2.0;
    let y = if top { at.y + icon.height - free } else { at.y - h + free };
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

fn show_menu(app: &AppHandle) {
    let Some(window) = app.get_webview_window(WINDOW) else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        let mut view = app.state::<Now>().view();
        view["opened"] = true.into();
        let _ = app.emit("menu", view);
        std::thread::sleep(Duration::from_millis(30));
        place(&window);
        let _ = window.show();
        let _ = window.set_focus();
        while window.is_visible().unwrap_or(false) {
            std::thread::sleep(Duration::from_secs(3));
            let _ = app.emit("menu", app.state::<Now>().view());
        }
    });
}

/// The three frames of movo's sign, drawn here. Black on a light bar and white on a dark one. macOS colours it by itself.
fn icon(white: bool) -> Image<'static> {
    const SIZE: usize = 44;
    let (ink, mut dots) = (if white { 255 } else { 0 }, vec![0u8; SIZE * SIZE * 4]);
    for (y, line) in dots.chunks_exact_mut(SIZE * 4).enumerate() {
        for (x, dot) in line.chunks_exact_mut(4).enumerate() {
            // Each bar is 10 by 16 dots with round corners of 3, and 4 dots lie between two of them
            let (px, py) = (x as f32 + 0.5 - 3.0, y as f32 + 0.5 - 14.0);
            let bar = (px / 14.0).floor();
            if !(0.0..3.0).contains(&bar) {
                continue;
            }
            let (dx, dy) = (((px - bar * 14.0) - 5.0).abs() - 2.0, (py - 8.0).abs() - 5.0);
            let far = (dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - 3.0).clamp(-0.5, 0.5);
            dot.copy_from_slice(&[ink, ink, ink, ((0.5 - far) * 255.0) as u8]);
        }
    }
    Image::new_owned(dots, SIZE as u32, SIZE as u32)
}

fn dark_bar() -> bool {
    cfg!(windows) && !said(&["reg.exe", "query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", "/v", "SystemUsesLightTheme"]).is_some_and(|t| t.contains("0x1"))
}

fn tray(app: &tauri::App) -> tauri::Result<()> {
    TrayIconBuilder::with_id(WINDOW)
        .icon(icon(dark_bar()))
        .icon_as_template(cfg!(target_os = "macos"))
        .tooltip("movo")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left | MouseButton::Right, button_state: MouseButtonState::Up, .. } = event {
                toggle(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(WINDOW) else { return };
    // The press on the icon has already closed the menu by taking the focus away
    let just = app.state::<Now>().closed.lock().unwrap().is_some_and(|t| t.elapsed() < Duration::from_millis(300));
    if window.is_visible().unwrap_or(false) {
        hide(app.clone());
    } else if !just {
        show_menu(app);
    }
}

/// The page's own colour, --card in kit.css.
fn card(theme: tauri::Theme) -> tauri::window::Color {
    if theme == tauri::Theme::Dark { tauri::window::Color(0x17, 0x18, 0x1b, 255) } else { tauri::window::Color(255, 255, 255, 255) }
}

/// For the test with --pretend, in a build for trying only: it presses the real window's buttons and reads what stands there.
#[cfg(debug_assertions)]
fn drive(app: &AppHandle) {
    let Some(folder) = app.state::<Now>().ground.pretend.clone() else { return };
    let app = app.clone();
    std::thread::spawn(move || loop {
        let next = folder.join("drive.js");
        if let Ok(script) = std::fs::read_to_string(&next) {
            let _ = std::fs::remove_file(&next);
            if let Some(window) = app.get_webview_window(WINDOW) {
                let _ = window.eval(script);
            }
        }
        std::thread::sleep(Duration::from_millis(50));
    });
}

#[tauri::command]
fn told(app: AppHandle, now: State<Now>, what: String) {
    let Some(folder) = now.ground.pretend.as_ref().filter(|_| cfg!(debug_assertions)) else { return };
    let window = app.get_webview_window(WINDOW).unwrap();
    let place = json!({ "visible": window.is_visible().unwrap_or(false), "size": window.inner_size().ok(), "at": window.outer_position().ok(), "icon": app.tray_by_id(WINDOW).and_then(|t| t.rect().ok().flatten()) });
    let _ = std::fs::write(folder.join("told.part"), json!({ "page": what, "window": place }).to_string()).and_then(|()| std::fs::rename(folder.join("told.part"), folder.join("told.json")));
}

pub fn show(ground: Ground, face: Face, hidden: bool, payload: Option<PathBuf>) {
    let mut builder = tauri::Builder::default();
    if face == Face::Menu && ground.pretend.is_none() {
        // Opened again while the icon is there: then somebody wants movo itself
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, words, _| {
            if !words.iter().any(|w| w == "--hidden") {
                open(app.clone(), app.state());
            }
        }));
    }
    let title = if ground.os == Os::Windows && face != Face::Menu { "movo setup" } else { "movo" };
    let first = Mutex::new(ground.port);
    let now = Now { ground, face, payload, reply: Reply::default(), busy: AtomicBool::new(false), port: first, closed: Mutex::new(None), asks: AtomicBool::new(false) };
    builder
        .manage(now)
        .invoke_handler(tauri::generate_handler![start, install, remove, port, open, close, quit, hide, pause, look, owner, boot, wake, size, told])
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            if face == Face::Menu {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("index.html".into())).title(title).visible(false).resizable(false).maximizable(false).inner_size(500.0, 380.0);
            if face == Face::Menu {
                window.decorations(false).transparent(true).shadow(false).always_on_top(true).skip_taskbar(true).inner_size(338.0, 360.0).build()?;
                tray(app)?;
                if !hidden {
                    let app = app.handle().clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(600));
                        show_menu(&app);
                    });
                }
            } else {
                // One surface up to the top edge, as in the prototype. Windows colours its own title bar
                #[cfg(target_os = "macos")]
                let window = window.title_bar_style(tauri::TitleBarStyle::Transparent);
                let window = window.build()?;
                let _ = window.set_background_color(Some(card(window.theme()?)));
            }
            #[cfg(debug_assertions)]
            drive(app.handle());
            Ok(())
        })
        .on_window_event(move |window, event| {
            let now = window.state::<Now>();
            match event {
                WindowEvent::CloseRequested { api, .. } if now.busy.load(Ordering::SeqCst) => api.prevent_close(),
                WindowEvent::ThemeChanged(theme) if face != Face::Menu => drop(window.set_background_color(Some(card(*theme)))),
                WindowEvent::Focused(false) if face == Face::Menu && !now.asks.load(Ordering::SeqCst) => {
                    *now.closed.lock().unwrap() = Some(Instant::now());
                    let _ = window.hide();
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("the window opens");
}
