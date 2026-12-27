//! The window has no rights, and the part that installs has no window. The window listens on this computer only and gives the other one a word that is
//! used once. They then send each other one JSON object per line.

use crate::ground::Ground;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::mpsc::{channel, TryRecvError};
use std::sync::Mutex;
use std::time::Duration;

const LONGEST: u64 = 64 * 1024;

pub struct Link {
    from: BufReader<TcpStream>,
    to: TcpStream,
}

impl Link {
    fn over(stream: TcpStream) -> std::io::Result<Link> {
        Ok(Link { to: stream.try_clone()?, from: BufReader::new(stream) })
    }

    pub fn join(port: u16, word: &str) -> std::io::Result<Link> {
        let mut link = Link::over(TcpStream::connect((Ipv4Addr::LOCALHOST, port))?)?;
        link.say(json!({ "word": word }))?;
        Ok(link)
    }

    pub fn say(&mut self, what: Value) -> std::io::Result<()> {
        writeln!(self.to, "{what}")
    }

    /// None when the other side is gone.
    pub fn hear(&mut self) -> Option<Value> {
        let mut line = String::new();
        let n = self.from.by_ref().take(LONGEST).read_line(&mut line).ok()?;
        if n == 0 { None } else { serde_json::from_str(&line).ok() }
    }
}

/// What the window sends while the work goes on: the port somebody chose.
#[derive(Default)]
pub struct Reply(Mutex<Option<TcpStream>>);

impl Reply {
    pub fn say(&self, what: Value) {
        if let Some(to) = self.0.lock().unwrap().as_mut() {
            let _ = writeln!(to, "{what}");
        }
    }
}

fn word() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("the system gives random numbers");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Starts the part with the rights and tells `hear` everything it says. Comes back when it is over.
pub fn work(ground: &Ground, job: &[&str], reply: &Reply, hear: impl Fn(Value)) {
    match run(ground, job, reply, &hear) {
        Ok(true) => {}
        Ok(false) => hear(json!({ "refused": true })),
        Err(why) => hear(json!({ "wrong": ["It didn't work", why] })),
    }
    *reply.0.lock().unwrap() = None;
}

fn run(ground: &Ground, job: &[&str], reply: &Reply, hear: &impl Fn(Value)) -> Result<bool, String> {
    let here = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|e| e.to_string())?;
    here.set_nonblocking(true).map_err(|e| e.to_string())?;
    let word = word();
    let mut words = vec!["--helper".to_string(), here.local_addr().map_err(|e| e.to_string())?.port().to_string(), word.clone()];
    words.extend(job.iter().map(|w| w.to_string()));
    let (tell, ended) = channel();
    let ground = ground.clone();
    std::thread::spawn(move || tell.send(as_admin(&ground, words)));
    let mut link = loop {
        if let Some(link) = here.accept().ok().and_then(|(stream, _)| greet(stream, &word)) {
            break link;
        }
        match ended.try_recv() {
            Ok(Ok(true)) | Err(TryRecvError::Disconnected) => return Err("The part that installs stopped before it began.".into()),
            Ok(Ok(false)) => return Ok(false),
            Ok(Err(why)) => return Err(why),
            Err(TryRecvError::Empty) => std::thread::sleep(Duration::from_millis(50)),
        }
    };
    *reply.0.lock().unwrap() = link.to.try_clone().ok();
    let mut over = false;
    while let Some(said) = link.hear() {
        over = said.get("done").is_some() || said.get("wrong").is_some();
        hear(said);
    }
    if over { Ok(true) } else { Err("The part that installs stopped in the middle.".into()) }
}

/// Another program on this computer could connect as well. Without the word it hears nothing.
fn greet(stream: TcpStream, word: &str) -> Option<Link> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let mut link = Link::over(stream).ok()?;
    let fits = link.hear()?["word"] == word;
    link.to.set_read_timeout(None).ok()?;
    fits.then_some(link)
}

fn as_admin(ground: &Ground, words: Vec<String>) -> Result<bool, String> {
    if let Some(folder) = &ground.pretend {
        if folder.join("refuse").exists() {
            return Ok(false);
        }
        let me = std::env::current_exe().map_err(|e| e.to_string())?;
        return std::process::Command::new(me).args(words).args(crate::pretending(ground)).status().map(|s| s.success()).map_err(|e| e.to_string());
    }
    #[cfg(windows)]
    return crate::windows::as_admin(&words);
    #[cfg(not(windows))]
    crate::mac::as_admin(&words)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair() -> (TcpListener, u16) {
        let here = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = here.local_addr().unwrap().port();
        (here, port)
    }

    #[test]
    fn the_right_word_opens_it_and_both_sides_talk() {
        let (here, port) = pair();
        let there = std::thread::spawn(move || {
            let mut link = Link::join(port, "abc").unwrap();
            link.say(json!({ "taken": 6686 })).unwrap();
            link.hear().unwrap()["port"].as_u64()
        });
        let mut link = greet(here.accept().unwrap().0, "abc").unwrap();
        assert_eq!(link.hear().unwrap()["taken"], 6686);
        link.say(json!({ "port": 6687 })).unwrap();
        assert_eq!(there.join().unwrap(), Some(6687));
        assert!(link.hear().is_none());
    }

    #[test]
    fn a_wrong_word_or_none_is_turned_away() {
        for say in ["{\"word\":\"abd\"}\n", "{\"word\":null}\n", "{}\n", "hello\n", ""] {
            let (here, port) = pair();
            let mut to = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            to.write_all(say.as_bytes()).unwrap();
            drop(to);
            assert!(greet(here.accept().unwrap().0, "abc").is_none(), "{say}");
        }
    }

    #[test]
    fn every_word_is_new() {
        assert_eq!(word().len(), 64);
        assert_ne!(word(), word());
    }
}
