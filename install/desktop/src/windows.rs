//! The commands that put movo on Windows and take it off again.

use crate::ground::{cmd, maybe, Cmd, Place};
use std::path::Path;

pub const DATA: &str = "C:\\ProgramData\\movo";
const ADMINS: &str = "*S-1-5-32-544:(OI)(CI)F";
const SYSTEM: &str = "*S-1-5-18:(OI)(CI)F";
const USERS: &str = "*S-1-5-32-545:(OI)(CI)RX";
const ACCOUNT: &str = "NT SERVICE\\movo";
const RUN: &str = "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const REMOVE: &str = "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\movo";
/// Windows' own rights for a service, and one more: whoever is signed in (IU) may start it (RP). Changing it stays with administrators.
const RIGHTS: &str = "D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWRPLOCRRC;;;IU)(A;;CCLCSWLOCRRC;;;SU)";

fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

fn shell(script: &str) -> Cmd {
    cmd(&["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script])
}

fn quoted(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// Says who owns a folder, as a number.
pub fn owner(p: &Path) -> Cmd {
    shell(&format!("(Get-Acl -LiteralPath {}).GetOwner([Security.Principal.SecurityIdentifier]).Value", quoted(&text(p))))
}

/// Before the first file is written: a folder on another disk may let everybody change what is in it, and the service runs from there.
pub fn close(p: &Place) -> Vec<Cmd> {
    let home = text(&p.home);
    vec![
        cmd(&["icacls.exe", &home, "/setowner", "*S-1-5-32-544", "/T", "/C", "/Q"]),
        cmd(&["icacls.exe", &home, "/inheritance:r", "/grant:r", ADMINS, SYSTEM, USERS]),
        maybe(&["icacls.exe", &format!("{home}\\*"), "/reset", "/T", "/C", "/Q"]),
    ]
}

/// Me is the number of whoever installs movo. Only they and administrators may read the menu's key.
pub fn service(p: &Place, me: &str) -> Vec<Cmd> {
    let (home, data, run, versions) = (text(&p.home), text(&p.data), format!("{}\\run", text(&p.home)), format!("{}\\versions", text(&p.home)));
    let (starts, menu, icon) = (format!("\"{home}\\server\\Movo.Server.exe\" keep --home \"{home}\""), format!("\"{}\" --hidden", text(&p.app)), text(&p.app));
    let (modify, read, mine) = (format!("{ACCOUNT}:(OI)(CI)M"), format!("{ACCOUNT}:(OI)(CI)RX"), format!("*{me}:(OI)(CI)R"));
    let entry = |name: &str, kind: &str, value: &str| cmd(&["reg.exe", "add", REMOVE, "/v", name, "/t", kind, "/d", value, "/f"]);
    vec![
        // It is there already after an update by hand. Then the next line says everything again
        maybe(&["sc.exe", "create", "movo", "binPath=", &starts, "start=", "auto", "obj=", ACCOUNT, "DisplayName=", "movo"]),
        cmd(&["sc.exe", "config", "movo", "binPath=", &starts, "obj=", ACCOUNT, "DisplayName=", "movo"]),
        cmd(&["sc.exe", "description", "movo", "Movies and series for everyone at home."]),
        cmd(&["sc.exe", "failure", "movo", "reset=", "86400", "actions=", "restart/5000/restart/15000/restart/60000"]),
        cmd(&["sc.exe", "failureflag", "movo", "1"]),
        cmd(&["sc.exe", "sdset", "movo", RIGHTS]),
        cmd(&["icacls.exe", &home, "/grant", &read]),
        cmd(&["icacls.exe", &versions, "/grant", &modify]),
        cmd(&["icacls.exe", &run, "/inheritance:r", "/grant:r", ADMINS, SYSTEM, &modify, &mine]),
        cmd(&["icacls.exe", &data, "/setowner", "*S-1-5-32-544", "/T", "/C", "/Q"]),
        cmd(&["icacls.exe", &data, "/inheritance:r", "/grant:r", ADMINS, SYSTEM, &modify]),
        maybe(&["icacls.exe", &format!("{data}\\*"), "/reset", "/T", "/C", "/Q"]),
        cmd(&["reg.exe", "add", RUN, "/v", "movo", "/t", "REG_SZ", "/d", &menu, "/f"]),
        entry("DisplayName", "REG_SZ", "movo"),
        entry("DisplayVersion", "REG_SZ", env!("CARGO_PKG_VERSION")),
        entry("DisplayIcon", "REG_SZ", &icon),
        entry("InstallLocation", "REG_SZ", &home),
        entry("UninstallString", "REG_SZ", &format!("\"{icon}\" --uninstall")),
        entry("NoModify", "REG_DWORD", "1"),
        entry("NoRepair", "REG_DWORD", "1"),
        shell(&format!("$s=New-Object -ComObject WScript.Shell; foreach($f in 'CommonDesktopDirectory','CommonPrograms'){{$l=$s.CreateShortcut([Environment]::GetFolderPath($f)+'\\movo.lnk'); $l.TargetPath={}; $l.Save()}}", quoted(&icon))),
        shell(&path(&format!("{home}\\bin"), true)),
    ]
}

/// Adds the folder with movo.cmd to everybody's path, or takes it out. The other entries stay as they are written, with their %names%.
fn path(bin: &str, add: bool) -> String {
    let add = if add { format!("$p+={}; ", quoted(bin)) } else { String::new() };
    format!("$k=[Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',$true); $p=@($k.GetValue('Path','','DoNotExpandEnvironmentNames') -split ';' | Where-Object {{$_ -and $_ -ne {}}}); {add}$k.SetValue('Path',($p -join ';'),'ExpandString'); [Environment]::SetEnvironmentVariable('movo_told',$null,'Machine')", quoted(bin))
}

/// Devices at home get in, and nobody on public networks.
pub fn firewall(port: u16) -> Vec<Cmd> {
    vec![shell(&format!("Remove-NetFirewallRule -DisplayName movo -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName movo -LocalPort {port} -Protocol TCP -Profile Private -Action Allow | Out-Null"))]
}

pub fn start() -> Vec<Cmd> {
    vec![cmd(&["sc.exe", "start", "movo"])]
}

pub fn stop() -> Vec<Cmd> {
    vec![maybe(&["sc.exe", "stop", "movo"])]
}

pub fn boot(on: bool) -> Vec<Cmd> {
    vec![cmd(&["sc.exe", "config", "movo", "start=", if on { "auto" } else { "demand" }])]
}

/// The menu holds movo.exe open. A setup that somebody named movo.exe must not end itself.
pub fn quit_menu(except: &[u32]) -> Vec<Cmd> {
    let mut words: Vec<String> = ["taskkill.exe", "/F", "/IM", "movo.exe"].map(String::from).into();
    words.extend(except.iter().flat_map(|pid| ["/FI".into(), format!("PID ne {pid}")]));
    vec![Cmd { words, may_fail: true }]
}

pub fn remove(p: &Place) -> Vec<Cmd> {
    vec![
        maybe(&["sc.exe", "delete", "movo"]),
        shell("Remove-NetFirewallRule -DisplayName movo -ErrorAction SilentlyContinue"),
        maybe(&["reg.exe", "delete", RUN, "/v", "movo", "/f"]),
        maybe(&["reg.exe", "delete", REMOVE, "/f"]),
        shell("foreach($f in 'CommonDesktopDirectory','CommonPrograms'){Remove-Item -ErrorAction SilentlyContinue ([Environment]::GetFolderPath($f)+'\\movo.lnk')}"),
        shell(&path(&format!("{}\\bin", text(&p.home)), false)),
    ]
}

/// The command in a terminal: movo new-password owner
pub const COMMAND: &str = "@\"%~dp0..\\server\\Movo.Server.exe\" keep --home \"%~dp0..\" run %*\r\n";

#[cfg(not(windows))]
pub fn disks() -> Vec<(String, String)> {
    vec![]
}

#[cfg(windows)]
pub use real::*;

#[cfg(windows)]
mod real {
    use std::path::{Path, PathBuf};
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED};
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives, MoveFileExW, MOVEFILE_DELAY_UNTIL_REBOOT};
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, ShellExecuteW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONINFORMATION, MB_OK, SW_HIDE, SW_SHOWNORMAL};

    pub fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain([0]).collect()
    }

    pub fn system(name: &str) -> PathBuf {
        let mut at = [0u16; 260];
        let n = unsafe { GetSystemDirectoryW(at.as_mut_ptr(), at.len() as u32) } as usize;
        let folder = PathBuf::from(String::from_utf16_lossy(&at[..n]));
        if name == "powershell.exe" { folder.join("WindowsPowerShell\\v1.0").join(name) } else { folder.join(name) }
    }

    /// The usual folder on the disk of Windows, and one on every other disk that is built in.
    pub fn disks() -> Vec<(String, String)> {
        const FIXED: u32 = 3;
        let windows = system("").to_string_lossy()[..1].to_uppercase();
        let usual = std::env::var("ProgramFiles").unwrap_or(format!("{windows}:\\Program Files"));
        let mut all = vec![format!("{usual}\\movo")];
        let there = unsafe { GetLogicalDrives() };
        for i in 0..26u8 {
            let letter = (b'A' + i) as char;
            if there & (1 << i) != 0 && letter.to_string() != windows && unsafe { GetDriveTypeW(wide(&format!("{letter}:\\")).as_ptr()) } == FIXED {
                all.push(format!("{letter}:\\movo"));
            }
        }
        all.into_iter().map(|p| (p.clone(), p)).collect()
    }

    pub fn open(address: &str) {
        unsafe { ShellExecuteW(std::ptr::null_mut(), wide("open").as_ptr(), wide(address).as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    }

    /// Starts this program again as an administrator and waits for its end. False when the person said no.
    pub fn as_admin(words: &[String]) -> Result<bool, String> {
        let me = std::env::current_exe().map_err(|e| e.to_string())?;
        let (verb, file, more) = (wide("runas"), wide(&me.to_string_lossy()), wide(&words.iter().map(|w| format!("\"{w}\"")).collect::<Vec<_>>().join(" ")));
        let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        (info.lpVerb, info.lpFile, info.lpParameters, info.nShow) = (verb.as_ptr(), file.as_ptr(), more.as_ptr(), SW_HIDE);
        unsafe {
            if ShellExecuteExW(&mut info) == 0 {
                return if GetLastError() == ERROR_CANCELLED { Ok(false) } else { Err("Windows couldn't start the part that installs.".into()) };
            }
            let mut code = 0;
            WaitForSingleObject(info.hProcess, INFINITE);
            GetExitCodeProcess(info.hProcess, &mut code);
            CloseHandle(info.hProcess);
            if code == 0 { Ok(true) } else { Err("The part that installs stopped in the middle.".into()) }
        }
    }

    pub fn later(path: &Path) {
        unsafe { MoveFileExW(wide(&path.to_string_lossy()).as_ptr(), std::ptr::null(), MOVEFILE_DELAY_UNTIL_REBOOT) };
    }

    /// Windows 11 has the part that shows the window. An old Windows 10 may not, and then only this can say so.
    pub fn needs_webview() -> bool {
        const KEY: &str = "Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        let there = ["HKLM\\SOFTWARE\\WOW6432Node\\", "HKLM\\SOFTWARE\\", "HKCU\\SOFTWARE\\"].iter().any(|root| crate::ground::said(&["reg.exe", "query", &format!("{root}{KEY}"), "/v", "pv"]).is_some_and(|t| t.contains('.')));
        if !there {
            let (text, title) = (wide("movo's window needs WebView2 from Microsoft, which is part of newer Windows. Choose OK to open the page where you can get it. Then start movo again."), wide("movo"));
            unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONINFORMATION) };
            open("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
        }
        !there
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place() -> Place {
        let at = |s: &str| std::path::PathBuf::from(s);
        Place { shown: "D:\\movo".into(), home: at("D:\\movo"), app: at("D:\\movo\\movo.exe"), server: at("D:\\movo\\server"), data: at(DATA), listen: "any" }
    }

    fn line(all: &[Cmd], begins: &str) -> String {
        all.iter().map(|c| c.words.join(" ")).find(|l| l.starts_with(begins)).unwrap_or_else(|| panic!("nothing begins with {begins}"))
    }

    #[test]
    fn the_service_has_an_account_of_its_own() {
        let all = service(&place(), "S-1-5-21-9-1001");
        assert_eq!(line(&all, "sc.exe create"), "sc.exe create movo binPath= \"D:\\movo\\server\\Movo.Server.exe\" keep --home \"D:\\movo\" start= auto obj= NT SERVICE\\movo DisplayName= movo");
        // Installing over it must not turn starting with the computer on again
        assert!(!line(&all, "sc.exe config").contains("start="));
    }

    #[test]
    fn the_key_and_the_data_are_closed_and_the_program_cannot_be_changed() {
        let all = service(&place(), "S-1-5-21-9-1001");
        assert_eq!(line(&all, "icacls.exe D:\\movo\\run "), "icacls.exe D:\\movo\\run /inheritance:r /grant:r *S-1-5-32-544:(OI)(CI)F *S-1-5-18:(OI)(CI)F NT SERVICE\\movo:(OI)(CI)M *S-1-5-21-9-1001:(OI)(CI)R");
        let data = line(&all, "icacls.exe C:\\ProgramData\\movo /inheritance:r");
        assert!(!data.contains("1001") && !data.contains("S-1-5-32-545"));
        assert!(line(&all, "icacls.exe D:\\movo /grant").ends_with("NT SERVICE\\movo:(OI)(CI)RX"));
        let words: Vec<String> = close(&place()).iter().chain(&all).flat_map(|c| c.words.clone()).collect();
        assert!(words.iter().all(|w| !w.contains("S-1-5-32-545:(OI)(CI)M") && !w.contains("S-1-1-0") && !w.contains("S-1-5-4:")));
    }

    #[test]
    fn everybody_may_start_the_service_and_nobody_else_change_it() {
        let signed_in = RIGHTS.split('(').find(|r| r.contains(";;;IU)")).unwrap();
        for (what, may) in [("RP", true), ("LC", true), ("WP", false), ("DC", false), ("WD", false), ("WO", false)] {
            assert_eq!(signed_in.split(';').nth(2).unwrap().as_bytes().chunks(2).any(|c| c == what.as_bytes()), may, "{what}");
        }
    }

    #[test]
    fn only_the_network_at_home_gets_in() {
        let all = firewall(6690);
        assert!(all[0].words[6].contains("-LocalPort 6690") && all[0].words[6].contains("-Profile Private ") && !all[0].words[6].contains("Public"));
    }

    #[test]
    fn a_quote_in_a_folder_stays_a_letter() {
        assert!(owner(Path::new("D:\\it's")).words[6].contains("-LiteralPath 'D:\\it''s')"));
        assert!(path("D:\\it's\\bin", true).contains("$p+='D:\\it''s\\bin'"));
    }

    #[cfg(windows)]
    #[test]
    fn windows_says_where_things_are() {
        assert!(disks()[0].0.ends_with(":\\Program Files\\movo"), "{:?}", disks());
        for tool in ["sc.exe", "icacls.exe", "reg.exe", "netstat.exe", "tasklist.exe", "taskkill.exe", "whoami.exe", "powershell.exe"] {
            assert!(system(tool).exists(), "{tool}");
        }
        let ground = crate::ground::Ground { os: crate::ground::Os::Windows, pretend: None, port: 1 };
        assert!(ground.me().starts_with("S-1-5-21-"), "{}", ground.me());
    }

    /// Changes the computer: only in a Windows that is thrown away afterwards. cargo test -- --ignored
    #[cfg(windows)]
    #[ignore]
    #[test]
    fn in_a_windows_to_throw_away() {
        let ground = crate::ground::Ground { os: crate::ground::Os::Windows, pretend: None, port: 1 };
        let place = ground.place("C:\\Program Files\\movo");
        for folder in ["run", "versions", "server"] {
            std::fs::create_dir_all(place.home.join(folder)).unwrap();
        }
        std::fs::create_dir_all(&place.data).unwrap();
        let mut failed = vec![];
        let mut each = |all: Vec<Cmd>| failed.extend(all.into_iter().filter(|one| ground.run(std::slice::from_ref(one)).is_err()).map(|one| one.words.join(" ")));
        each(close(&place));
        each(service(&place, &ground.me()));
        each(firewall(6686));
        let said = crate::ground::said(&["reg.exe", "query", "HKLM\\SYSTEM\\CurrentControlSet\\Services\\movo", "/v", "ImagePath"]).unwrap();
        assert!(said.contains("\"C:\\Program Files\\movo\\server\\Movo.Server.exe\" keep --home \"C:\\Program Files\\movo\""), "{said}");
        assert!(crate::ground::said(&["reg.exe", "query", RUN, "/v", "movo"]).unwrap().contains("\"C:\\Program Files\\movo\\movo.exe\" --hidden"));
        assert!(ground.boots() && ground.stopped());
        each(boot(false));
        let off = !ground.boots();
        each(remove(&place));
        assert!(crate::ground::said(&["sc.exe", "query", "movo"]).is_none());
        assert!(failed.is_empty() && off, "off: {off}, these failed: {failed:#?}");
    }

    #[test]
    fn the_menu_is_quit_but_not_the_setup() {
        assert_eq!(quit_menu(&[1, 2])[0].words.join(" "), "taskkill.exe /F /IM movo.exe /FI PID ne 1 /FI PID ne 2");
    }
}
