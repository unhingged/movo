//! The commands that put movo on a Mac, and the small files it needs there.

use crate::ground::{cmd, maybe, Cmd, Place};
use std::path::Path;

pub const HOME: &str = "/Library/movo";
pub const DATA: &str = "/Library/Application Support/movo";
pub const LABEL: &str = "com.unhingged.movo";
pub const SERVICE: &str = "system/com.unhingged.movo";
pub const DAEMON: &str = "/Library/LaunchDaemons/com.unhingged.movo.plist";
pub const AGENT: &str = "/Library/LaunchAgents/com.unhingged.movo.menu.plist";
pub const COMMAND: &str = "/usr/local/bin/movo";
const LAUNCH: &str = "/bin/launchctl";

fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// Lists the accounts of this Mac, to find a number for movo's own.
pub fn accounts() -> Option<String> {
    crate::ground::said(&["/usr/bin/dscl", ".", "-list", "/Users", "UniqueID"])
}

/// The account called _movo: nobody can sign in with it, and it owns nothing but movo's data. Apple keeps 450 to 499 for such accounts.
pub fn account(accounts: &str) -> Result<Vec<Cmd>, String> {
    let taken: Vec<(&str, u32)> = accounts.lines().filter_map(|l| l.split_once(char::is_whitespace)).filter_map(|(n, id)| Some((n, id.trim().parse().ok()?))).collect();
    if taken.iter().any(|(name, _)| *name == "_movo") {
        return Ok(vec![]);
    }
    let id = (450..500).find(|id| taken.iter().all(|(_, t)| t != id)).ok_or("This Mac has no number left for movo's own account.")?.to_string();
    let make = |what: &str, name: &str, value: &str| cmd(&["/usr/bin/dscl", ".", "-create", what, name, value]);
    let (group, user) = ("/Groups/_movo", "/Users/_movo");
    Ok(vec![
        cmd(&["/usr/bin/dscl", ".", "-create", group]),
        make(group, "PrimaryGroupID", &id),
        make(group, "RealName", "movo"),
        cmd(&["/usr/bin/dscl", ".", "-create", user]),
        make(user, "UniqueID", &id),
        make(user, "PrimaryGroupID", &id),
        make(user, "UserShell", "/usr/bin/false"),
        make(user, "NFSHomeDirectory", "/var/empty"),
        make(user, "RealName", "movo"),
        make(user, "IsHidden", "1"),
    ])
}

/// Me is the name of whoever installs movo. Only they and administrators may read the menu's key.
pub fn service(p: &Place) -> Vec<Cmd> {
    let (home, data, run, versions, app) = (text(&p.home), text(&p.data), text(&p.run()), text(&p.home.join("versions")), text(&p.app));
    let server = text(&p.server.join("Movo.Server"));
    let wall = "/usr/libexec/ApplicationFirewall/socketfilterfw";
    vec![
        cmd(&["/usr/sbin/chown", "-R", "root:wheel", &app, &home]),
        cmd(&["/bin/chmod", "-R", "go-w", &app]),
        cmd(&["/usr/sbin/chown", "-R", "_movo:_movo", &versions, &run, &data]),
        cmd(&["/bin/chmod", "700", &data]),
        cmd(&["/usr/sbin/chown", "root:wheel", DAEMON, AGENT, COMMAND]),
        cmd(&["/bin/chmod", "644", DAEMON, AGENT]),
        cmd(&["/bin/chmod", "755", COMMAND]),
        cmd(&[LAUNCH, "enable", SERVICE]),
        // Only matters when somebody has turned the firewall of macOS on
        maybe(&[wall, "--add", &server]),
        maybe(&[wall, "--unblockapp", &server]),
    ]
}

/// Closes the folder with the menu's key. These rights pass on to every file that is written there later.
pub fn readers(run: &Path, me: &str) -> Vec<Cmd> {
    let run = text(run);
    let may = |who: &str| cmd(&["/bin/chmod", "+a", &format!("{who} allow list,search,read,readattr,readextattr,readsecurity,file_inherit,directory_inherit"), &run]);
    vec![cmd(&["/bin/chmod", "-N", &run]), cmd(&["/bin/chmod", "700", &run]), may(&format!("user:{me}")), may("group:admin")]
}

pub fn start() -> Vec<Cmd> {
    vec![cmd(&[LAUNCH, "bootstrap", "system", DAEMON])]
}

pub fn stop() -> Vec<Cmd> {
    vec![maybe(&[LAUNCH, "bootout", SERVICE])]
}

pub fn boot(on: bool) -> Vec<Cmd> {
    vec![cmd(&[LAUNCH, if on { "enable" } else { "disable" }, SERVICE])]
}

/// The account goes last, when nothing belongs to it any more but the data somebody may want to keep.
pub fn remove() -> Vec<Cmd> {
    vec![maybe(&["/usr/bin/dscl", ".", "-delete", "/Users/_movo"]), maybe(&["/usr/bin/dscl", ".", "-delete", "/Groups/_movo"])]
}

fn plist(inside: &str) -> String {
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n{inside}</dict>\n</plist>\n")
}

fn words(all: &[&str]) -> String {
    let safe = |w: &&str| format!("<string>{}</string>", w.replace('&', "&amp;").replace('<', "&lt;"));
    format!("<array>{}</array>", all.iter().map(safe).collect::<String>())
}

pub fn daemon(p: &Place) -> String {
    let start = words(&[&text(&p.server.join("Movo.Server")), "keep", "--home", &text(&p.home)]);
    plist(&format!("  <key>Label</key><string>{LABEL}</string>\n  <key>ProgramArguments</key>{start}\n  <key>UserName</key><string>_movo</string>\n  <key>GroupName</key><string>_movo</string>\n  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>\n  <key>ExitTimeOut</key><integer>40</integer>\n"))
}

/// The menu, for everybody who signs in. It may be quit, so nothing starts it again before the next time.
pub fn agent(p: &Place) -> String {
    let start = words(&[&text(&p.app.join("Contents/MacOS/movo")), "--hidden"]);
    plist(&format!("  <key>Label</key><string>{LABEL}.menu</string>\n  <key>ProgramArguments</key>{start}\n  <key>RunAtLoad</key><true/>\n  <key>LimitLoadToSessionType</key><string>Aqua</string>\n"))
}

/// The command in a terminal: movo new-password owner. As movo's own account, so no file ends up belonging to root.
pub fn command(p: &Place) -> String {
    format!("#!/bin/sh\nexec sudo -u _movo \"{}\" keep --home \"{}\" run \"$@\"\n", text(&p.server.join("Movo.Server")), text(&p.home))
}

#[cfg(not(windows))]
/// Starts this program again as root, after macOS asked for a password or a finger. False when the person said no.
pub fn as_admin(all: &[String]) -> Result<bool, String> {
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let line = std::iter::once(text(&me)).chain(all.iter().cloned()).map(|w| format!("'{}'", w.replace('\'', "'\\''"))).collect::<Vec<_>>().join(" ");
    let script = format!("do shell script \"{}\" with prompt \"movo wants to change its background service.\" with administrator privileges", line.replace('\\', "\\\\").replace('"', "\\\""));
    let done = std::process::Command::new("/usr/bin/osascript").args(["-e", &script]).output().map_err(|e| e.to_string())?;
    if done.status.success() {
        return Ok(true);
    }
    if String::from_utf8_lossy(&done.stderr).contains("-128") { Ok(false) } else { Err("The part that installs stopped in the middle.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(windows))]
    fn place() -> Place {
        let ground = crate::ground::Ground { os: crate::ground::Os::Mac, pretend: None, port: 1 };
        ground.place("/Volumes/A & B/Applications")
    }

    #[test]
    fn the_account_takes_a_free_number() {
        let said = |all: Vec<Cmd>| all.iter().map(|c| c.words.join(" ")).collect::<Vec<_>>();
        let all = said(account("root   0\n_a  450\n_b\t451\nnora 501\n").unwrap());
        assert!(all.contains(&"/usr/bin/dscl . -create /Users/_movo UniqueID 452".to_string()) && all.contains(&"/usr/bin/dscl . -create /Users/_movo UserShell /usr/bin/false".to_string()));
        assert!(account("_movo 460").unwrap().is_empty());
        assert!(account(&(450..500).map(|n| format!("_x{n} {n}\n")).collect::<String>()).is_err());
    }

    #[cfg(not(windows))]
    #[test]
    fn the_files_say_what_starts() {
        let daemon = daemon(&place());
        assert!(daemon.contains("<array><string>/Volumes/A &amp; B/Applications/movo.app/Contents/Resources/server/Movo.Server</string><string>keep</string><string>--home</string><string>/Library/movo</string></array>"));
        assert!(daemon.contains("<key>UserName</key><string>_movo</string>") && !agent(&place()).contains("KeepAlive"));
        assert_eq!(command(&place()), "#!/bin/sh\nexec sudo -u _movo \"/Volumes/A & B/Applications/movo.app/Contents/Resources/server/Movo.Server\" keep --home \"/Library/movo\" run \"$@\"\n");
    }

    /// For real, in a folder of its own: the key that the server writes later gets the same two readers and nobody else.
    #[cfg(target_os = "macos")]
    #[test]
    fn only_two_may_read_the_key() {
        let run = std::env::temp_dir().join(format!("movo-run-{}", std::process::id()));
        std::fs::create_dir_all(&run).unwrap();
        let ground = crate::ground::Ground { os: crate::ground::Os::Mac, pretend: None, port: 1 };
        ground.run(&readers(&run, ground.me().as_str())).unwrap();
        ground.run(&readers(&run, ground.me().as_str())).unwrap();
        std::fs::write(run.join("tray.json"), "{}").unwrap();
        let said = crate::ground::said(&["/bin/ls", "-lea", run.join("tray.json").to_str().unwrap()]).unwrap();
        let folder = crate::ground::said(&["/bin/ls", "-led", run.to_str().unwrap()]).unwrap();
        std::fs::remove_dir_all(&run).unwrap();
        assert!(folder.starts_with("drwx------"), "{folder}");
        assert_eq!(folder.matches(" allow ").count(), 2, "{folder}");
        assert!(said.matches("inherited allow read").count() == 2 && said.contains("group:admin") && !said.contains("write"), "{said}");
    }
}
