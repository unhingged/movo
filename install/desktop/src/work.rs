//! The part with the rights: installs movo, removes it, and turns starting with the computer on or off.

use crate::ground::{who, Cmd, Ground, Os, Place};
use crate::link::Link;
use crate::{mac, movo, payload, windows};
use serde_json::json;
use std::fs;
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

type Did<T = ()> = Result<T, String>;

fn plain(e: std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::StorageFull => "There isn't enough room on this disk.".into(),
        _ => format!("A file couldn't be written: {e}"),
    }
}

/// Job is what the window asked for. The words come from a program without rights, so each one is checked.
pub fn run(ground: &Ground, link: &mut Link, job: &[String], payload: Option<PathBuf>) -> bool {
    let job: Vec<&str> = job.iter().map(String::as_str).collect();
    let did = match job[..] {
        ["install", dir, me, window] => install(ground, link, dir, me, window.parse().unwrap_or(0), payload),
        ["remove", all, window] => remove(ground, all == "all", window.parse().unwrap_or(0)).map(|()| 0),
        ["boot", on] => ground.set_boots(on == "on").map(|()| 0),
        _ => Err("The window asked for something this part doesn't know.".into()),
    };
    let fine = did.is_ok();
    let _ = link.say(match did {
        Ok(port) => json!({ "done": port }),
        Err(why) => json!({ "wrong": [if job[0] == "install" { "movo isn't running yet" } else { "It didn't work" }, why] }),
    });
    fine
}

fn fits(os: Os, me: &str) -> bool {
    !me.is_empty() && me.chars().all(|c| c.is_ascii_digit() || c == '-' || (os == Os::Windows && c == 'S') || (os == Os::Mac && (c.is_ascii_alphanumeric() || "._".contains(c))))
}

fn install(ground: &Ground, link: &mut Link, dir: &str, me: &str, window: u32, from: Option<PathBuf>) -> Did<u16> {
    if !ground.choices().iter().any(|(at, _)| at == dir) || !fits(ground.os, me) {
        return Err("The window asked for something this part doesn't know.".into());
    }
    let place = ground.place(dir);
    let say = |link: &mut Link, i: u8| link.say(json!({ "i": i })).map_err(|_| "The window was closed.".to_string());

    let boots = ground.installed().is_none() || ground.boots();
    say(link, 0)?;
    copy(ground, &place, window, from)?;
    say(link, 1)?;
    service(ground, &place, me)?;
    say(link, 2)?;
    let mut port = place.port();
    loop {
        port = free(link, port)?;
        place.save(port).map_err(plain)?;
        if ground.os == Os::Windows {
            ground.run(&windows::firewall(port))?;
        }
        say(link, 3)?;
        // What an earlier start wrote says nothing about this one
        let _ = fs::remove_file(place.run().join("keeper.json"));
        ground.start(&place)?;
        if up(ground, &place, port)? {
            if !boots {
                ground.set_boots(false)?;
            }
            return Ok(port);
        }
        // Somebody took the port in the seconds between
        ground.stop(&place)?;
        say(link, 2)?;
    }
}

fn copy(ground: &Ground, place: &Place, window: u32, from: Option<PathBuf>) -> Did {
    for (folder, shown) in [(&place.home, &place.shown), (&place.data, &place.data.display().to_string())] {
        if !ground.ours(folder) {
            return Err(format!("There is a folder at {shown} already that movo didn't make. Move it away, then try again."));
        }
    }
    let old = ground.installed();
    if let Some(old) = &old {
        ground.stop(old)?;
        if ground.os == Os::Windows {
            ground.run(&windows::quit_menu(&[std::process::id(), window]))?;
        }
    } else if ground.os == Os::Windows && fs::read_dir(&place.home).is_ok_and(|mut d| d.next().is_some()) {
        return Err(format!("There is another folder at {} already, with something in it. Choose another place, or move that folder away.", place.shown));
    }
    if place.home.is_symlink() || place.data.is_symlink() {
        return Err(format!("{} is only a link to another folder. Remove the link, then try again.", if place.home.is_symlink() { &place.shown } else { "The folder for movo's data" }));
    }
    let me = std::env::current_exe().map_err(plain)?;
    for folder in [&place.home, &place.data, &place.run(), &place.home.join("versions")] {
        fs::create_dir_all(folder).map_err(plain)?;
    }
    match ground.os {
        Os::Windows => {
            ground.run(&windows::close(place))?;
            let fresh = place.home.join("new");
            let _ = fs::remove_dir_all(&fresh);
            payload::unpack(&from.unwrap_or(me), &fresh).map_err(plain)?;
            swap(&fresh.join("server"), &place.server)?;
            swap(&fresh.join("movo.exe"), &place.app)?;
            fs::remove_dir_all(&fresh).map_err(plain)?;
            fs::create_dir_all(place.home.join("bin")).and_then(|()| fs::write(place.home.join("bin").join("movo.cmd"), windows::COMMAND)).map_err(plain)?;
        }
        Os::Mac => {
            // The app this runs from: movo.app/Contents/MacOS/movo
            let app = from.or_else(|| me.ancestors().nth(3).map(Path::to_path_buf)).filter(|a| a.join("Contents/Resources/server").is_dir()).ok_or("The server is missing in this copy of movo. Download it again.")?;
            if app != place.app {
                let fresh = place.app.with_extension("new");
                let _ = fs::remove_dir_all(&fresh);
                fs::create_dir_all(fresh.parent().unwrap()).map_err(plain)?;
                // Keeps the signature and the rights, but not the mark of a download: whoever installs it has just agreed to that
                let ditto = std::process::Command::new("/usr/bin/ditto").arg("--noqtn").arg(&app).arg(&fresh).output().map_err(plain)?;
                if !ditto.status.success() {
                    return Err(format!("movo couldn't be copied: {}", String::from_utf8_lossy(&ditto.stderr).trim()));
                }
                swap(&fresh, &place.app)?;
            }
            for (at, text) in [(mac::DAEMON, mac::daemon(place)), (mac::AGENT, mac::agent(place)), (mac::COMMAND, mac::command(place))] {
                let at = ground.on(at);
                fs::create_dir_all(at.parent().unwrap()).and_then(|()| fs::write(&at, text)).map_err(plain)?;
            }
        }
    }
    let port = old.map_or(ground.port, |o| o.port());
    place.save(port).map_err(plain)
}

/// The new one takes the place of the old one in two renames, so a power cut never leaves half of it.
fn swap(fresh: &Path, to: &Path) -> Did {
    let old = to.with_extension("old");
    let gone = |p: &Path| if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) };
    let _ = gone(&old);
    if to.exists() {
        fs::rename(to, &old).map_err(plain)?;
    }
    fs::rename(fresh, to).map_err(plain)?;
    let _ = gone(&old);
    Ok(())
}

fn service(ground: &Ground, place: &Place, me: &str) -> Did {
    match ground.os {
        Os::Windows => ground.run(&windows::service(place, me)),
        Os::Mac => {
            let accounts = if ground.pretend.is_some() { String::new() } else { mac::accounts().ok_or("macOS doesn't list its accounts.")? };
            ground.run(&mac::account(&accounts)?)?;
            ground.run(&mac::service(place))?;
            let readers: Vec<Cmd> = mac::readers(&place.run(), me);
            // On one's own folder this works without rights, so --pretend does it for real
            Ground { pretend: None, ..ground.clone() }.run(&readers)
        }
    }
}

/// Something may listen for this computer only, or for the newer kind of addresses only. Both leave the port free for a part of the calls.
/// It tries the port for this computer only: to listen for others, even for a moment, makes a firewall ask about the setup.
pub fn taken(port: u16) -> bool {
    TcpStream::connect_timeout(&(Ipv4Addr::LOCALHOST, port).into(), Duration::from_millis(500)).is_ok()
        || TcpStream::connect_timeout(&(std::net::Ipv6Addr::LOCALHOST, port).into(), Duration::from_millis(500)).is_ok()
        || TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_err()
}

fn free(link: &mut Link, mut port: u16) -> Did<u16> {
    while taken(port) {
        let next = (port.max(1023) + 1..=65535).find(|p| !taken(*p)).unwrap_or(6687);
        link.say(json!({ "taken": port, "by": who(port), "free": next })).map_err(|_| "The window was closed.")?;
        port = loop {
            let said = link.hear().ok_or("The window was closed before a port was chosen. Start the setup again, and it goes on from there.")?;
            if let Some(n) = said["port"].as_u64().filter(|n| (1024..=65535).contains(n)) {
                break n as u16;
            }
        };
    }
    Ok(port)
}

/// False when the port was taken after all.
fn up(ground: &Ground, place: &Place, port: u16) -> Did<bool> {
    let until = Instant::now() + Duration::from_secs(120);
    let mut seen = Instant::now();
    // The system starts it again by itself a few times, so it is only over when it stays down
    while Instant::now() < until && seen.elapsed() < Duration::from_secs(25) {
        if movo::ready(port) {
            return Ok(true);
        }
        match movo::keeper(&place.run())["state"].as_str() {
            Some("port") => return Ok(false),
            Some("broken") => break,
            _ => std::thread::sleep(Duration::from_millis(400)),
        }
        if !ground.stopped() {
            seen = Instant::now();
        }
    }
    Err(format!("It is installed, but it doesn't answer. What it says about that is in {}. Choose Install to try again.", place.data.join("log").join("start.log").display()))
}

fn remove(ground: &Ground, all: bool, window: u32) -> Did {
    let Some(place) = ground.installed() else { return Ok(()) };
    ground.stop(&place)?;
    match ground.os {
        Os::Windows => {
            ground.run(&windows::quit_menu(&[std::process::id(), window]))?;
            ground.run(&windows::remove(&place))?;
            // This very program can't go while it runs, but it can move. Then its folder can go now, and a movo installed later is safe from the end of this one
            #[cfg(windows)]
            if ground.pretend.is_none() {
                let aside = place.home.with_file_name(format!("movo-{}.old", std::process::id()));
                fs::rename(&place.app, &aside).map_err(plain)?;
                windows::later(&aside);
            }
        }
        Os::Mac => {
            ground.run(&mac::remove())?;
            for file in [mac::DAEMON, mac::AGENT, mac::COMMAND] {
                let _ = fs::remove_file(ground.on(file));
            }
            fs::remove_dir_all(&place.app).map_err(plain)?;
        }
    }
    fs::remove_dir_all(&place.home).map_err(plain)?;
    if all {
        fs::remove_dir_all(&place.data).map_err(plain)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_port_is_taken_however_somebody_listens() {
        // Listening for others would make the Mac of whoever runs this ask about its firewall
        let all: &[&str] = if cfg!(target_os = "macos") { &["127.0.0.1:0", "[::1]:0"] } else { &["127.0.0.1:0", "0.0.0.0:0", "[::1]:0", "[::]:0"] };
        for at in all {
            let other = TcpListener::bind(at).unwrap();
            let port = other.local_addr().unwrap().port();
            assert!(taken(port), "{at}");
            assert!(cfg!(windows) || who(port).is_some(), "{at}");
            drop(other);
            assert!(!taken(port), "{at}");
        }
    }

    #[test]
    fn only_a_person_can_be_named() {
        assert!(fits(Os::Windows, "S-1-5-21-1111111111-222-333-1001") && fits(Os::Mac, "nora.k_2"));
        for (os, bad) in [(Os::Windows, ""), (Os::Windows, "S-1-1-0 /grant x"), (Os::Windows, "Everyone"), (Os::Mac, "a allow write"), (Os::Mac, "nora\nx"), (Os::Mac, "a'b")] {
            assert!(!fits(os, bad), "{bad}");
        }
    }
}
