//! What a setup carries behind its own end: a zip with the server and this program. Then sixteen bytes say where it begins and how long it is,
//! and eight that it is one. A signature comes behind that, so the end is looked for.

use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path};

const MARK: &[u8; 8] = b"MOVOZIP1";
const SEARCH: u64 = 64 * 1024;

pub fn add(program: &Path, zip: &Path, to: &Path) -> io::Result<()> {
    fs::copy(program, to)?;
    let mut out = fs::OpenOptions::new().append(true).open(to)?;
    let start = out.metadata()?.len();
    let size = io::copy(&mut File::open(zip)?, &mut out)?;
    out.write_all(&start.to_le_bytes())?;
    out.write_all(&size.to_le_bytes())?;
    out.write_all(MARK)
}

/// The part of a file that holds the zip. None when it carries nothing.
pub fn find(file: &mut File) -> io::Result<Option<(u64, u64)>> {
    let len = file.metadata()?.len();
    let from = len.saturating_sub(SEARCH);
    file.seek(SeekFrom::Start(from))?;
    let mut end = Vec::new();
    file.read_to_end(&mut end)?;
    let Some(at) = end.windows(8).rposition(|w| w == MARK).filter(|at| *at >= 16) else { return Ok(None) };
    let number = |i: usize| u64::from_le_bytes(end[i..i + 8].try_into().unwrap());
    let (start, size) = (number(at - 16), number(at - 8));
    Ok((start.checked_add(size) == Some(from + at as u64 - 16)).then_some((start, size)))
}

struct Part {
    file: File,
    start: u64,
    size: u64,
    at: u64,
}

impl Read for Part {
    fn read(&mut self, into: &mut [u8]) -> io::Result<usize> {
        let most = into.len().min((self.size - self.at.min(self.size)) as usize);
        self.file.seek(SeekFrom::Start(self.start + self.at))?;
        let n = self.file.read(&mut into[..most])?;
        self.at += n as u64;
        Ok(n)
    }
}

impl Seek for Part {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        let at = match to {
            SeekFrom::Start(n) => n as i64,
            SeekFrom::End(n) => self.size as i64 + n,
            SeekFrom::Current(n) => self.at as i64 + n,
        };
        self.at = u64::try_from(at).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
        Ok(self.at)
    }
}

/// From holds the zip at its end, or is one itself.
pub fn unpack(from: &Path, to: &Path) -> io::Result<()> {
    let mut file = File::open(from)?;
    let (start, size) = match find(&mut file)? {
        Some(part) => part,
        None => (0, file.metadata()?.len()),
    };
    let mut zip = zip::ZipArchive::new(Part { file, start, size, at: 0 }).map_err(io::Error::other)?;
    for i in 0..zip.len() {
        let mut one = zip.by_index(i).map_err(io::Error::other)?;
        let name = one.enclosed_name().filter(|n| n.components().all(|c| matches!(c, Component::Normal(_)))).ok_or_else(|| io::Error::other("a file in it leads outside"))?;
        let path = to.join(name);
        if one.is_dir() {
            fs::create_dir_all(&path)?;
            continue;
        }
        fs::create_dir_all(path.parent().unwrap())?;
        io::copy(&mut one, &mut File::create(&path)?)?;
        #[cfg(unix)]
        if let Some(mode) = one.unix_mode() {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(mode & 0o755))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn folder(name: &str) -> PathBuf {
        let at = std::env::temp_dir().join(format!("movo-payload-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&at);
        fs::create_dir_all(&at).unwrap();
        at
    }

    fn setup(at: &Path, name: &str) -> PathBuf {
        let mut zip = zip::ZipWriter::new(File::create(at.join("box.zip")).unwrap());
        zip.start_file(name, zip::write::SimpleFileOptions::default().unix_permissions(0o755)).unwrap();
        zip.write_all(&[7; 5000]).unwrap();
        zip.finish().unwrap();
        fs::write(at.join("movo.exe"), b"the program").unwrap();
        add(&at.join("movo.exe"), &at.join("box.zip"), &at.join("setup.exe")).unwrap();
        at.join("setup.exe")
    }

    #[test]
    fn it_comes_out_as_it_went_in_also_when_signed() {
        let at = folder("whole");
        let setup = setup(&at, "server/Movo.Server");
        // A signature lies behind the end
        fs::OpenOptions::new().append(true).open(&setup).unwrap().write_all(&[9; 12000]).unwrap();
        unpack(&setup, &at.join("out")).unwrap();
        assert_eq!(fs::read(at.join("out/server/Movo.Server")).unwrap(), [7; 5000]);
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&fs::metadata(at.join("out/server/Movo.Server")).unwrap().permissions()) & 0o777, 0o755);
        fs::remove_dir_all(at).unwrap();
    }

    #[test]
    fn nothing_leads_outside() {
        let at = folder("outside");
        let setup = setup(&at, "../outside.txt");
        assert!(unpack(&setup, &at.join("out")).is_err() && !at.join("outside.txt").exists());
        fs::remove_dir_all(at).unwrap();
    }

    #[test]
    fn half_a_setup_or_none_says_so() {
        let at = folder("half");
        let setup = setup(&at, "server/a");
        assert!(unpack(&at.join("movo.exe"), &at.join("out")).is_err());
        // The front is missing, as when a download was cut and put together again
        let whole = fs::read(&setup).unwrap();
        fs::write(at.join("cut.exe"), &whole[100..]).unwrap();
        assert!(find(&mut File::open(at.join("cut.exe")).unwrap()).unwrap().is_none());
        fs::remove_dir_all(at).unwrap();
    }
}
