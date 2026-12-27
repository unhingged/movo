//! What movo stands on: the system it is installed on. Everything that changes the computer goes through here, so `--pretend <folder>` can do the
//! same with the files under that folder, write the commands into commands.txt instead of running them, and start the server as an ordinary program.

use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Os {
    Windows,
    Mac,
}

/// One command. The words stay apart, so a path with a space in it needs no quotes.
#[derive(Clone, Debug, PartialEq)]
pub struct Cmd {
    pub words: Vec<String>,
    /// It may fail, such as removing what isn't there.
    pub may_fail: bool,
}

pub fn cmd(words: &[&str]) -> Cmd {
    Cmd { words: words.iter().map(|w| w.to_string()).collect(), may_fail: false }
}

pub fn maybe(words: &[&str]) -> Cmd {
    Cmd { may_fail: true, ..cmd(words) }
}

#[derive(Clone)]
pub struct Ground {
    pub os: Os,
    pub pretend: Option<PathBuf>,
    /// The port a new movo asks for first.
    pub port: u16,
}

/// Where the parts of one installed movo are. `shown` is what a person chose, before --pretend moves it.
#[derive(Clone, Debug)]
pub struct Place {
    pub shown: String,
    pub home: PathBuf,
    pub app: PathBuf,
    pub server: PathBuf,
    pub data: PathBuf,
    /// Who may reach it: the home network, or this computer only while it pretends.
    pub listen: &'static str,
}

impl Place {
    pub fn run(&self) -> PathBuf {
        self.home.join("run")
    }

    pub fn config(&self) -> Value {
        fs::read(self.home.join("movo.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
    }

    pub fn port(&self) -> u16 {
        self.config()["port"].as_u64().and_then(|n| n.try_into().ok()).unwrap_or(crate::PORT)
    }

    pub fn save(&self, port: u16) -> std::io::Result<()> {
        // What somebody added by hand, such as "args", stays
        let mut all = self.config();
        if !all.is_object() {
            all = json!({ "listen": self.listen });
        }
        (all["data"], all["app"], all["port"]) = (json!(self.data), json!(self.app), port.into());
        fs::write(self.home.join("movo.json"), serde_json::to_vec_pretty(&all)?)
    }
}

impl Ground {
    /// A path of the system, or its place under the folder that pretends to be one.
    pub fn on(&self, path: &str) -> PathBuf {
        match &self.pretend {
            None => PathBuf::from(path),
            Some(folder) => folder.join(path.replace(':', "").replace('\\', "/").trim_start_matches('/')),
        }
    }

    /// Where the program can go: the value, and the words for it.
    pub fn choices(&self) -> Vec<(String, String)> {
        match (self.os, &self.pretend) {
            (Os::Windows, Some(_)) => ["C:\\Program Files\\movo", "D:\\movo"].map(|p| (p.into(), p.into())).into(),
            (Os::Mac, Some(_)) => vec![("/Applications".into(), "Applications, on this Mac".into()), ("/Volumes/Storage/Applications".into(), "Applications, on the disk Storage".into())],
            (Os::Windows, None) => crate::windows::disks(),
            (Os::Mac, None) => {
                let mut all = vec![("/Applications".to_string(), "Applications, on this Mac".to_string())];
                // A disk that has that folder. On a disk image it is only a link
                for disk in fs::read_dir("/Volumes").into_iter().flatten().flatten().filter(|d| !d.path().is_symlink()) {
                    let to = disk.path().join("Applications");
                    if to.is_dir() && !to.is_symlink() {
                        all.push((to.to_string_lossy().into(), format!("Applications, on the disk {}", disk.file_name().to_string_lossy())));
                    }
                }
                all
            }
        }
    }

    pub fn place(&self, shown: &str) -> Place {
        let (home, app, server, data) = match self.os {
            Os::Windows => (shown.to_string(), format!("{shown}\\movo.exe"), format!("{shown}\\server"), crate::windows::DATA.to_string()),
            Os::Mac => (crate::mac::HOME.into(), format!("{shown}/movo.app"), format!("{shown}/movo.app/Contents/Resources/server"), crate::mac::DATA.into()),
        };
        Place { shown: shown.into(), home: self.on(&home), app: self.on(&app), server: self.on(&server), data: self.on(&data), listen: if self.pretend.is_some() { "local" } else { "any" } }
    }

    /// The movo that is on this computer already.
    pub fn installed(&self) -> Option<Place> {
        self.choices().iter().map(|(at, _)| self.place(at)).find(|p| p.config()["app"].as_str().is_some_and(|app| Path::new(app) == p.app))
    }

    /// Whether an administrator made a folder, or nobody yet. On Windows anybody may make one at these places, and movo would believe what is in it.
    pub fn ours(&self, folder: &Path) -> bool {
        if self.os == Os::Mac || self.pretend.is_some() || !folder.exists() {
            return true;
        }
        tool(&crate::windows::owner(folder).words).output().is_ok_and(|o| ["S-1-5-32-544", "S-1-5-18"].contains(&String::from_utf8_lossy(&o.stdout).trim()))
    }

    pub fn run(&self, all: &[Cmd]) -> Result<(), String> {
        for one in all {
            if let Some(folder) = &self.pretend {
                self.note(folder, &one.words.join(" "));
                continue;
            }
            match tool(&one.words).output() {
                Ok(done) if done.status.success() || one.may_fail => {}
                Ok(done) => return Err(format!("{} said: {}", one.words[0], String::from_utf8_lossy(if done.stderr.is_empty() { &done.stdout } else { &done.stderr }).trim())),
                Err(_) if one.may_fail => {}
                Err(e) => return Err(format!("{} couldn't be started: {e}", one.words[0])),
            }
        }
        Ok(())
    }

    fn note(&self, folder: &Path, line: &str) {
        use std::io::Write;
        let _ = fs::OpenOptions::new().create(true).append(true).open(folder.join("commands.txt")).and_then(|mut f| writeln!(f, "{line}"));
    }

    pub fn start(&self, place: &Place) -> Result<(), String> {
        self.run(&match self.os {
            Os::Windows => crate::windows::start(),
            Os::Mac => crate::mac::start(),
        })?;
        let Some(folder) = &self.pretend else { return Ok(()) };
        let child = Command::new(place.server.join("Movo.Server")).args(["keep", "--home"]).arg(&place.home).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
        fs::write(folder.join("keeper.pid"), child.id().to_string()).map_err(|e| e.to_string())
    }

    /// Comes back when the server is down, so its files are free.
    pub fn stop(&self, place: &Place) -> Result<(), String> {
        self.run(&match self.os {
            Os::Windows => crate::windows::stop(),
            Os::Mac => crate::mac::stop(),
        })?;
        if let Some(pid) = self.pretend.as_ref().and_then(|f| fs::read_to_string(f.join("keeper.pid")).ok()) {
            let _ = Command::new("kill").arg(&pid).status();
            let until = Instant::now() + Duration::from_secs(20);
            while Instant::now() < until && Command::new("kill").args(["-0", &pid]).stderr(Stdio::null()).status().is_ok_and(|s| s.success()) {
                std::thread::sleep(Duration::from_millis(100));
            }
            let _ = fs::remove_file(self.pretend.as_ref().unwrap().join("keeper.pid"));
        }
        let until = Instant::now() + Duration::from_secs(40);
        while self.pretend.is_none() && !self.stopped() {
            if Instant::now() > until {
                return Err("The movo that is here already didn't stop.".into());
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        let _ = place;
        Ok(())
    }

    /// Whether the system says that the service doesn't run.
    pub fn stopped(&self) -> bool {
        match (&self.pretend, self.os) {
            (Some(folder), _) => fs::read_to_string(folder.join("keeper.pid")).ok().and_then(|pid| said(&["/bin/ps", "-o", "stat=", "-p", &pid])).is_none_or(|t| t.starts_with('Z')),
            (None, Os::Windows) => said(&["sc.exe", "query", "movo"]).is_none_or(|t| t.contains("STOPPED")),
            (None, Os::Mac) => said(&["/bin/launchctl", "print", crate::mac::SERVICE]).is_none(),
        }
    }

    pub fn boots(&self) -> bool {
        match (&self.pretend, self.os) {
            (Some(folder), _) => !folder.join("boot-off").exists(),
            // The number, because the words around it depend on the language of Windows
            (None, Os::Windows) => said(&["reg.exe", "query", "HKLM\\SYSTEM\\CurrentControlSet\\Services\\movo", "/v", "Start"]).is_some_and(|t| t.contains("0x2")),
            (None, Os::Mac) => !said(&["/bin/launchctl", "print-disabled", "system"]).is_some_and(|t| t.lines().any(|l| l.contains(&format!("\"{}\"", crate::mac::LABEL)) && (l.contains("disabled") || l.contains("true")))),
        }
    }

    pub fn set_boots(&self, on: bool) -> Result<(), String> {
        self.run(&match self.os {
            Os::Windows => crate::windows::boot(on),
            Os::Mac => crate::mac::boot(on),
        })?;
        if let Some(folder) = &self.pretend {
            let off = folder.join("boot-off");
            return if on { fs::remove_file(off).or(Ok(())) } else { fs::write(off, "") }.map_err(|e: std::io::Error| e.to_string());
        }
        Ok(())
    }

    /// Who sits here: the one who may read the menu's key. On Windows its number, which stays the same when the name changes.
    pub fn me(&self) -> String {
        match (&self.pretend, self.os) {
            (Some(_), Os::Windows) => "S-1-5-21-1-2-3-1001".into(),
            (None, Os::Windows) => said(&["whoami.exe", "/user", "/fo", "csv", "/nh"]).and_then(|t| t.split(|c: char| c.is_whitespace() || "\",".contains(c)).find(|w| w.starts_with("S-1-")).map(String::from)).unwrap_or_default(),
            (_, Os::Mac) => said(&["/usr/bin/id", "-un"]).unwrap_or_default().trim().into(),
        }
    }

    pub fn open(&self, address: &str) {
        if let Some(folder) = &self.pretend {
            return self.note(folder, &format!("open {address}"));
        }
        #[cfg(windows)]
        crate::windows::open(address);
        #[cfg(not(windows))]
        let _ = Command::new("/usr/bin/open").arg(address).status();
    }
}

fn tool(words: &[String]) -> Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // From the system's own folder, whatever else is called the same. And no black window
        let mut c = Command::new(crate::windows::system(&words[0]));
        c.args(&words[1..]).creation_flags(0x0800_0000).stdin(Stdio::null());
        c
    }
    #[cfg(not(windows))]
    {
        let mut c = Command::new(&words[0]);
        c.args(&words[1..]).stdin(Stdio::null());
        c
    }
}

/// What a command answers. None when it failed.
pub fn said(words: &[&str]) -> Option<String> {
    tool(&cmd(words).words).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
}

/// Which program listens on a port. None when the system doesn't say.
pub fn who(port: u16) -> Option<String> {
    if cfg!(windows) {
        let list = said(&["netstat.exe", "-ano"])?;
        let pid = listener(&list, port)?;
        said(&["tasklist.exe", "/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])?.trim().strip_prefix('"')?.split('"').next().map(String::from)
    } else {
        said(&["/usr/sbin/lsof", "-nP", &format!("-iTCP:{port}"), "-sTCP:LISTEN", "-Fc"])?.lines().find_map(|l| l.strip_prefix('c').map(String::from))
    }
}

/// The number of the program that listens, out of what netstat says. The word for listening is in the language of Windows, but its other side is always port 0.
fn listener(list: &str, port: u16) -> Option<&str> {
    list.lines().map(|l| l.split_whitespace().collect::<Vec<_>>()).find(|w| w.len() == 5 && w[1].ends_with(&format!(":{port}")) && w[2].ends_with(":0")).map(|w| w[4])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn netstat_is_read_in_every_language() {
        let list = "\nAktive Verbindungen\n\n  Proto  Lokale Adresse         Remoteadresse          Status           PID\n  TCP    127.0.0.1:52001        127.0.0.1:6686         HERGESTELLT     77\n  TCP    0.0.0.0:16686          0.0.0.0:0              ABHÖREN         88\n  TCP    [::1]:6686             [::]:0                 ABHÖREN         4242\n  UDP    0.0.0.0:6687           *:*                                    99\n";
        assert_eq!((listener(list, 6686), listener(list, 6687), listener(list, 52001)), (Some("4242"), None, None));
    }

    #[test]
    fn the_settings_keep_what_somebody_added() {
        let at = std::env::temp_dir().join(format!("movo-json-{}", std::process::id()));
        let place = Ground { os: Os::Windows, pretend: Some(at.clone()), port: 1 }.place("D:\\movo");
        fs::create_dir_all(&place.home).unwrap();
        place.save(6686).unwrap();
        assert_eq!((place.port(), place.config()["listen"].as_str()), (6686, Some("local")));
        assert_eq!(Ground { os: Os::Mac, pretend: None, port: 1 }.place("/Applications").listen, "any");
        fs::write(place.home.join("movo.json"), r#"{"port":6686,"listen":"home","args":["--proxy","10.0.0.2"]}"#).unwrap();
        place.save(6690).unwrap();
        assert_eq!((place.port(), place.config()["listen"].as_str(), place.config()["args"][1].as_str()), (6690, Some("home"), Some("10.0.0.2")));
        fs::remove_dir_all(at).unwrap();
    }

    #[test]
    fn a_pretended_place_stays_under_its_folder() {
        let ground = Ground { os: Os::Windows, pretend: Some("/x".into()), port: 1 };
        let place = ground.place("D:\\movo");
        assert_eq!((place.app, place.data), ("/x/D/movo/movo.exe".into(), PathBuf::from("/x/C/ProgramData/movo")));
    }
}
