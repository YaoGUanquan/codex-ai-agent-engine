use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::error::Error;
use std::fs::{self, File};
use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime};

const MAX_CACHE: u64 = 512 * 1024 * 1024;
const EXPIRES_AFTER: Duration = Duration::from_secs(30 * 24 * 3600);
const MAX_ENTRY: u64 = 32 * 1024 * 1024;
const MAX_GIT: u64 = 104 * 1024 * 1024;

type Result<T> = std::result::Result<T, Box<dyn Error>>;
type Entries = BTreeMap<String, (String, String)>;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "kebab-case")]
enum Request {
    Fingerprint {
        lengths: Vec<usize>,
    },
    Git {
        root: PathBuf,
        args: Vec<String>,
        input: String,
    },
    Compare {
        current: Vec<Finding>,
        previous: Vec<Finding>,
    },
    Inventory {
        current: BTreeMap<String, String>,
        previous: BTreeMap<String, String>,
    },
    Load {
        dir: PathBuf,
        slot: String,
    },
    Save {
        dir: PathBuf,
        slot: String,
        entries: Entries,
    },
}

#[derive(Deserialize)]
struct Finding {
    identity: String,
    level: String,
    metrics: Option<HashMap<String, f64>>,
}

fn worsened(now: &Finding, old: &Finding) -> bool {
    (now.level == "error" && old.level != "error")
        || now.metrics.iter().flatten().any(|(name, value)| {
            *value
                > old
                    .metrics
                    .as_ref()
                    .and_then(|metrics| metrics.get(name))
                    .copied()
                    .unwrap_or(0.0)
        })
}

fn compare(current: &[Finding], previous: &[Finding]) -> Value {
    let mut entries = Vec::<VecDeque<usize>>::new();
    let mut by_key = HashMap::new();
    for (i, item) in previous.iter().enumerate() {
        let position = *by_key.entry(&item.identity).or_insert_with(|| {
            entries.push(VecDeque::new());
            entries.len() - 1
        });
        entries[position].push_back(i);
    }
    let states: Vec<_> = current
        .iter()
        .map(|item| {
            match by_key
                .get(&item.identity)
                .and_then(|&position| entries[position].pop_front())
            {
                Some(i) if worsened(item, &previous[i]) => "worsened",
                Some(_) => "history",
                None => "new",
            }
        })
        .collect();
    // JavaScript emits identities in insertion order and unmatched duplicates in reverse order.
    let resolved: Vec<_> = entries
        .iter()
        .flat_map(|items| items.iter().rev())
        .copied()
        .filter(|&i| previous[i].level != "blocked")
        .collect();
    json!({"states": states, "resolved": resolved})
}

fn inventory(current: &BTreeMap<String, String>, previous: &BTreeMap<String, String>) -> Value {
    let mut added = 0;
    let mut edited = 0;
    let mut removed = 0;
    for (path, fingerprint) in current {
        match previous.get(path) {
            None => added += 1,
            Some(old) if old != fingerprint => edited += 1,
            Some(_) => (),
        }
    }
    for path in previous.keys() {
        if !current.contains_key(path) {
            removed += 1;
        }
    }
    json!({"added": added, "edited": edited, "removed": removed})
}

fn fingerprints(mut reader: impl Read, lengths: Vec<usize>) -> Result<Value> {
    let size = lengths
        .iter()
        .try_fold(0usize, |total, &length| total.checked_add(length));
    if lengths.iter().any(|&length| length > 4 * 1024 * 1024)
        || size.is_none_or(|size| size > 96 * 1024 * 1024)
    {
        return Err("Invalid input size".into());
    }
    let mut hashes = Vec::with_capacity(lengths.len());
    for length in lengths {
        let mut input = (&mut reader).take(length as u64);
        let mut hash = Sha256::new();
        if io::copy(&mut input, &mut hash)? != length as u64 {
            return Err("Incomplete fingerprint input".into());
        }
        hashes.push(format!("{:x}", hash.finalize()));
    }
    Ok(json!(hashes))
}

fn git(root: &Path, args: &[String], input: &str) -> Result<()> {
    match args.first().map(String::as_str) {
        Some("rev-parse" | "ls-files" | "ls-tree" | "cat-file") => (),
        Some("--literal-pathspecs")
            if args
                .get(1)
                .is_some_and(|name| name == "ls-files" || name == "ls-tree") => {}
        _ => return Err("Unsupported Git operation".into()),
    }
    let mut child = match Command::new("git")
        .arg("--no-optional-locks")
        .args(args)
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(child) => child,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            println!("null");
            return Ok(());
        }
        Err(error) => return Err(error.into()),
    };
    let mut stdin = child.stdin.take().ok_or("Cannot open Git input")?;
    let stdout = child.stdout.take().ok_or("Cannot open Git output")?;
    let mut output = Vec::new();
    let transfer = std::thread::scope(|scope| {
        let writer = scope.spawn(|| {
            let result = stdin.write_all(input.as_bytes());
            drop(stdin);
            result
        });
        let result = stdout.take(MAX_GIT + 1).read_to_end(&mut output);
        if result.is_err() || output.len() as u64 > MAX_GIT {
            let _ = child.kill();
        }
        (result, writer.join())
    });
    let status = child.wait()?;
    if output.len() as u64 > MAX_GIT {
        return Err("Git output exceeds limit".into());
    }
    transfer.0?;
    if status.success() {
        transfer.1.map_err(|_| "Git input failed")??;
    }
    let mut stdout = io::stdout().lock();
    writeln!(stdout, "{}", json!(status.code().unwrap_or(-1)))?;
    if status.success() {
        stdout.write_all(&output)?;
    }
    Ok(())
}

fn cache_path(dir: &Path, slot: &str) -> Result<PathBuf> {
    if slot.len() != 64 || !slot.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Invalid cache key".into());
    }
    Ok(dir.join(format!("{slot}.json")))
}

fn load(dir: &Path, slot: &str) -> Result<Value> {
    let path = cache_path(dir, slot)?;
    let entries = (|| -> Result<Entries> {
        let metadata = fs::symlink_metadata(&path)?;
        if !metadata.is_file()
            || metadata
                .modified()?
                .elapsed()
                .is_ok_and(|age| age > EXPIRES_AFTER)
        {
            return Err("Invalid cache entry".into());
        }
        let mut input = File::open(&path)?.take(MAX_ENTRY + 1);
        let mut bytes = Vec::new();
        input.read_to_end(&mut bytes)?;
        if bytes.len() as u64 > MAX_ENTRY {
            return Err("Oversized cache entry".into());
        }
        let (checksum, data) = bytes.split_at_checked(64).ok_or("Missing cache checksum")?;
        if checksum != format!("{:x}", Sha256::digest(data)).as_bytes() {
            return Err("Corrupt cache entry".into());
        }
        Ok(serde_json::from_slice(data)?)
    })();
    if entries.is_ok() {
        if let Ok(file) = File::options().write(true).open(&path) {
            let _ = file.set_modified(SystemTime::now());
        }
    }
    Ok(json!(entries.unwrap_or_default()))
}

fn sweep(dir: &Path) -> io::Result<()> {
    let mut volumes = Vec::new();
    let mut total = 0;
    for item in fs::read_dir(dir)?.flatten() {
        let name = item.file_name();
        let Some(key) = name.to_str().and_then(|name| name.strip_suffix(".json")) else {
            continue;
        };
        if key.len() != 64 || !key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            continue;
        }
        let Ok(meta) = item.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let Ok(modified) = meta.modified() else {
            continue;
        };
        total += meta.len();
        volumes.push((modified, meta.len(), item.path()));
    }
    volumes.sort_unstable();
    for (modified, size, path) in volumes {
        let expired = modified.elapsed().is_ok_and(|age| age > EXPIRES_AFTER);
        if (expired || total > MAX_CACHE) && fs::remove_file(path).is_ok() {
            total -= size;
        }
    }
    Ok(())
}

fn save(dir: &Path, slot: &str, entries: &Entries) -> Result<Value> {
    let path = cache_path(dir, slot)?;
    let bytes = serde_json::to_vec(entries)?;
    if bytes.len() as u64 + 64 > MAX_ENTRY {
        return Ok(json!(false));
    }
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    write!(file, "{:x}", Sha256::digest(&bytes))?;
    file.write_all(&bytes)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    sweep(dir)?;
    Ok(json!(true))
}

fn run() -> Result<()> {
    let mut reader = io::stdin().lock();
    let mut header = String::new();
    (&mut reader).take(MAX_ENTRY * 2).read_line(&mut header)?;
    let response = match serde_json::from_str(&header)? {
        Request::Fingerprint { lengths } => fingerprints(reader, lengths)?,
        Request::Git { root, args, input } => return git(&root, &args, &input),
        Request::Compare { current, previous } => compare(&current, &previous),
        Request::Inventory { current, previous } => inventory(&current, &previous),
        Request::Load { dir, slot } => load(&dir, &slot)?,
        Request::Save { dir, slot, entries } => save(&dir, &slot, &entries)?,
    };
    serde_json::to_writer(io::stdout().lock(), &response)?;
    Ok(())
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--protocol") {
        println!("1");
    } else if run().is_err() {
        eprintln!("Incremental engine operation failed.");
        std::process::exit(2);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn comparisons_preserve_duplicate_order_and_escalation() {
        let read = |value: Value| serde_json::from_value::<Vec<Finding>>(value).unwrap();
        let previous = read(json!([
            {"identity":"x","level":"review"},
            {"identity":"y","level":"review"},
            {"identity":"x","level":"review"},
            {"identity":"z","level":"blocked"},
            {"identity":"y","level":"review"}
        ]));
        let current = read(json!([
            {"identity":"x","level":"error"},
            {"identity":"new","level":"review"}
        ]));
        assert_eq!(
            compare(&current, &previous),
            json!({"states":["worsened","new"],"resolved":[2,4,1]})
        );
    }

    #[test]
    fn corrupt_expired_and_concurrent_entries_remain_safe() {
        let dir = tempfile::tempdir().unwrap();
        let slot = "a".repeat(64);
        let first = BTreeMap::from([("a".to_owned(), ("1".to_owned(), "{}".to_owned()))]);
        let second = BTreeMap::from([("a".to_owned(), ("2".to_owned(), "[]".to_owned()))]);
        std::thread::scope(|scope| {
            let first_write = scope.spawn(|| save(dir.path(), &slot, &first).is_ok());
            let second_write = scope.spawn(|| save(dir.path(), &slot, &second).is_ok());
            assert!(first_write.join().unwrap());
            assert!(second_write.join().unwrap());
        });
        let path = cache_path(dir.path(), &slot).unwrap();
        let found = load(dir.path(), &slot).unwrap();
        assert!(found == json!(first) || found == json!(second));
        let file = File::options().write(true).open(&path).unwrap();
        file.set_modified(SystemTime::now() - EXPIRES_AFTER - Duration::from_secs(60))
            .unwrap();
        assert_eq!(load(dir.path(), &slot).unwrap(), json!({}));
        drop(file);
        fs::write(path, b"incomplete").unwrap();
        assert_eq!(load(dir.path(), &slot).unwrap(), json!({}));
    }
}
