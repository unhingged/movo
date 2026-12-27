//! movo on a desktop: the setup window, the small menu next to the clock, and the window that removes movo. The server itself is another program.

mod app;
mod ground;
mod link;
mod mac;
mod movo;
mod payload;
mod windows;
mod work;

use ground::{Ground, Os};
use std::path::PathBuf;

/// "movo" on a phone's keypad.
pub const PORT: u16 = 6686;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Face {
    Setup,
    Menu,
    Gone,
}

struct Args {
    ground: Ground,
    payload: Option<PathBuf>,
    helper: Option<Vec<String>>,
    face: Option<Face>,
    hidden: bool,
}

fn read(all: impl IntoIterator<Item = String>) -> Result<Args, String> {
    let os = if cfg!(windows) { Os::Windows } else { Os::Mac };
    let mut args = Args { ground: Ground { os, pretend: None, port: PORT }, payload: None, helper: None, face: None, hidden: false };
    let mut all = all.into_iter().peekable();
    while let Some(one) = all.next() {
        let mut next = || all.next().ok_or(format!("{one} needs something behind it"));
        match one.as_str() {
            "--pretend" => args.ground.pretend = Some(PathBuf::from(next()?)),
            "--os" => args.ground.os = if next()? == "windows" { Os::Windows } else { Os::Mac },
            "--port" => args.ground.port = next()?.parse().map_err(|_| "--port needs a number")?,
            "--payload" => args.payload = Some(PathBuf::from(next()?)),
            "--setup" => args.face = Some(Face::Setup),
            "--menu" => args.face = Some(Face::Menu),
            "--uninstall" => args.face = Some(Face::Gone),
            "--hidden" => (args.face, args.hidden) = (Some(Face::Menu), true),
            "--helper" => {
                let mut words = vec![];
                while let Some(word) = all.next_if(|w| !w.starts_with("--")) {
                    words.push(word);
                }
                args.helper = Some(words);
            }
            // macOS and Tauri may add words of their own
            _ => {}
        }
    }
    // Another system or another payload only without rights, so nobody can hand the installed one something of their own
    if args.ground.pretend.is_none() {
        (args.ground.os, args.ground.port, args.payload) = (os, PORT, None);
    }
    Ok(args)
}

/// Hands --pretend on to a second start of this program.
fn pretending(ground: &Ground) -> Vec<String> {
    let Some(folder) = &ground.pretend else { return vec![] };
    ["--pretend", &folder.to_string_lossy(), "--os", if ground.os == Os::Windows { "windows" } else { "mac" }, "--port", &ground.port.to_string()].map(String::from).into()
}

pub fn main() {
    let words: Vec<String> = std::env::args().skip(1).collect();
    if let [add, program, zip, to] = &words[..] {
        if add == "--add-payload" {
            payload::add(program.as_ref(), zip.as_ref(), to.as_ref()).expect("the setup can be written");
            return;
        }
    }
    let args = match read(words) {
        Ok(args) => args,
        Err(why) => {
            eprintln!("{why}");
            std::process::exit(2);
        }
    };
    if let Some(words) = args.helper {
        let [port, word, job @ ..] = &words[..] else { std::process::exit(2) };
        let joined = port.parse().ok().and_then(|port| link::Link::join(port, word).ok());
        let Some(mut link) = joined.filter(|_| !job.is_empty()) else { std::process::exit(2) };
        std::process::exit(if work::run(&args.ground, &mut link, job, args.payload) { 0 } else { 1 });
    }
    // A folder can't be removed while a program works in it
    #[cfg(windows)]
    let _ = std::env::set_current_dir(std::env::temp_dir());
    #[cfg(windows)]
    if windows::needs_webview() {
        return;
    }
    // Opened from where it is installed it is the menu. From anywhere else it is a setup
    let here = std::env::current_exe().unwrap_or_default();
    let installed = args.ground.installed().filter(|p| args.ground.pretend.is_some() || here.starts_with(if args.ground.os == Os::Windows { &p.home } else { &p.app }));
    let face = args.face.filter(|f| *f == Face::Setup || installed.is_some()).unwrap_or(if installed.is_some() { Face::Menu } else { Face::Setup });
    app::show(args.ground, face, args.hidden, args.payload);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(line: &str) -> Args {
        read(line.split(' ').map(String::from)).unwrap()
    }

    #[test]
    fn the_words_say_what_it_is() {
        assert_eq!(of("--hidden").face, Some(Face::Menu));
        assert_eq!(of("--uninstall").face, Some(Face::Gone));
        assert_eq!(of("--helper 5000 abc install D:\\movo S-1-5 12 --pretend /tmp/x").helper.unwrap(), ["5000", "abc", "install", "D:\\movo", "S-1-5", "12"]);
        assert!(read(["--pretend".to_string()]).is_err());
    }

    #[test]
    fn nothing_foreign_is_installed_with_rights() {
        let args = of("--payload /tmp/other.zip --os windows --port 99");
        assert_eq!((args.payload, args.ground.os, args.ground.port), (None, if cfg!(windows) { Os::Windows } else { Os::Mac }, PORT));
        assert!(of("--payload /tmp/other.zip --pretend /tmp/x").payload.is_some());
    }
}
