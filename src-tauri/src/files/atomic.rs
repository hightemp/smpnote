//! Crash-safe replacement of file contents.

use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

/// Replaces the content of `path`, creating the file if needed.
///
/// The new content is written next to the target and renamed over it, so a crash leaves either the
/// old or the new version. When a rename would lose a hard link or the owner, or the directory is
/// not writable, the file is overwritten in place instead; the session backup covers that case.
pub fn write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let target = resolve(path)?;
    if let Some(metadata) = existing(&target)? {
        // A rename would succeed even for read-only files, so check access explicitly.
        File::options().write(true).open(&target)?;
        if hard_links(&metadata) > 1 {
            return overwrite(&target, bytes);
        }
        return match stage(&target, bytes) {
            Ok(staged) if same_owner(&metadata, &staged)? => commit(staged, &target),
            Ok(_) => overwrite(&target, bytes),
            Err(error) if error.kind() == io::ErrorKind::PermissionDenied => {
                overwrite(&target, bytes)
            }
            Err(error) => Err(error),
        };
    }
    commit(stage(&target, bytes)?, &target)
}

/// Follows symlinks so that the link itself survives. A missing file keeps its path as is.
fn resolve(path: &Path) -> io::Result<PathBuf> {
    match fs::canonicalize(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(path.to_path_buf()),
        result => result,
    }
}

fn existing(path: &Path) -> io::Result<Option<fs::Metadata>> {
    match fs::metadata(path) {
        Ok(metadata) => Ok(Some(metadata)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Writes the new content to a temporary file that is deleted unless committed.
fn stage(target: &Path, bytes: &[u8]) -> io::Result<NamedTempFile> {
    let directory = match target.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent,
        _ => Path::new("."),
    };
    let mut builder = tempfile::Builder::new();
    builder.prefix(".smpnote-");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // Same default as regular files; the process umask still applies.
        builder.permissions(fs::Permissions::from_mode(0o666));
    }
    let mut file = builder.tempfile_in(directory)?;
    if let Some(metadata) = existing(target)? {
        file.as_file().set_permissions(metadata.permissions())?;
    }
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    Ok(file)
}

fn commit(staged: NamedTempFile, target: &Path) -> io::Result<()> {
    #[cfg(windows)]
    let Some(staged) = replace_keeping_metadata(staged, target) else {
        return Ok(());
    };
    staged.persist(target).map_err(|error| error.error)?;
    #[cfg(unix)]
    if let Some(parent) = target.parent().filter(|p| !p.as_os_str().is_empty()) {
        // Makes the rename itself durable. The content is already safe, so failure is not fatal.
        let _ = File::open(parent).and_then(|directory| directory.sync_all());
    }
    Ok(())
}

/// Keeps the ACL, attributes and alternate streams of the original file, which a rename drops.
/// Returns the staged file when there is nothing to replace or the file system cannot do it.
#[cfg(windows)]
fn replace_keeping_metadata(staged: NamedTempFile, target: &Path) -> Option<tempfile::TempPath> {
    use std::{os::windows::ffi::OsStrExt, ptr::null};
    use windows_sys::Win32::Storage::FileSystem::ReplaceFileW;

    // The handle has to be closed before the system can replace the file.
    let staged = staged.into_temp_path();
    let wide = |path: &Path| -> Vec<u16> { path.as_os_str().encode_wide().chain([0]).collect() };
    let (from, to) = (wide(&staged), wide(target));
    // SAFETY: both paths are NUL-terminated and outlive the call; the other pointers may be null.
    let replaced = unsafe { ReplaceFileW(to.as_ptr(), from.as_ptr(), null(), 0, null(), null()) };
    (replaced == 0).then_some(staged)
}

fn overwrite(target: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = File::options().write(true).truncate(true).open(target)?;
    file.write_all(bytes)?;
    file.sync_all()
}

#[cfg(unix)]
fn hard_links(metadata: &fs::Metadata) -> u64 {
    std::os::unix::fs::MetadataExt::nlink(metadata)
}

#[cfg(not(unix))]
fn hard_links(_: &fs::Metadata) -> u64 {
    1
}

#[cfg(unix)]
fn same_owner(original: &fs::Metadata, staged: &NamedTempFile) -> io::Result<bool> {
    use std::os::unix::fs::MetadataExt;
    let staged = staged.as_file().metadata()?;
    Ok((original.uid(), original.gid()) == (staged.uid(), staged.gid()))
}

#[cfg(not(unix))]
fn same_owner(_: &fs::Metadata, _: &NamedTempFile) -> io::Result<bool> {
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn creates_and_replaces_files() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        write(&path, b"one").unwrap();
        write(&path, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(
            fs::read_dir(dir.path()).unwrap().count(),
            1,
            "temp file left behind"
        );
    }

    #[test]
    fn interruption_before_commit_keeps_the_old_content() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "old").unwrap();
        drop(stage(&path, b"new").unwrap());
        assert_eq!(fs::read(&path).unwrap(), b"old");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn refuses_to_replace_a_read_only_file() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "old").unwrap();
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions.clone()).unwrap();
        let error = write(&path, b"new").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::PermissionDenied);
        assert_eq!(fs::read(&path).unwrap(), b"old");
        // Windows cannot delete read-only files when the directory is cleaned up.
        #[allow(clippy::permissions_set_readonly_false)]
        permissions.set_readonly(false);
        fs::set_permissions(&path, permissions).unwrap();
    }

    #[test]
    fn reports_a_missing_directory() {
        let dir = tempdir().unwrap();
        let error = write(&dir.path().join("none/a.txt"), b"x").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::NotFound);
    }

    #[cfg(unix)]
    mod unix {
        use super::*;
        use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};

        #[test]
        fn keeps_permissions() {
            let dir = tempdir().unwrap();
            let path = dir.path().join("run.sh");
            fs::write(&path, "old").unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o754)).unwrap();
            write(&path, b"new").unwrap();
            assert_eq!(fs::metadata(&path).unwrap().mode() & 0o777, 0o754);
        }

        #[test]
        fn new_files_get_the_usual_permissions() {
            let dir = tempdir().unwrap();
            let (ours, usual) = (dir.path().join("a"), dir.path().join("b"));
            write(&ours, b"x").unwrap();
            fs::write(&usual, "x").unwrap();
            assert_eq!(
                fs::metadata(ours).unwrap().mode(),
                fs::metadata(usual).unwrap().mode()
            );
        }

        #[test]
        fn writes_through_symlinks() {
            let dir = tempdir().unwrap();
            let (target, link) = (dir.path().join("target"), dir.path().join("link"));
            fs::write(&target, "old").unwrap();
            symlink("target", &link).unwrap();
            write(&link, b"new").unwrap();
            assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
            assert_eq!(fs::read(&target).unwrap(), b"new");
        }

        #[test]
        fn keeps_hard_links_together() {
            let dir = tempdir().unwrap();
            let (a, b) = (dir.path().join("a"), dir.path().join("b"));
            fs::write(&a, "a much longer old text").unwrap();
            fs::hard_link(&a, &b).unwrap();
            write(&a, b"new").unwrap();
            assert_eq!(fs::read(&b).unwrap(), b"new");
        }

        #[test]
        fn writes_when_only_the_file_is_writable() {
            let dir = tempdir().unwrap();
            let path = dir.path().join("a");
            fs::write(&path, "old").unwrap();
            fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o555)).unwrap();
            let result = write(&path, b"new");
            fs::set_permissions(dir.path(), fs::Permissions::from_mode(0o755)).unwrap();
            result.unwrap();
            assert_eq!(fs::read(&path).unwrap(), b"new");
        }
    }

    #[cfg(windows)]
    #[test]
    fn keeps_windows_metadata() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("a.txt");
        fs::write(&path, "old").unwrap();
        // Like ACLs, an alternate data stream is lost when a file is merely renamed over.
        let stream = dir.path().join("a.txt:note");
        fs::write(&stream, "kept").unwrap();
        write(&path, b"new").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(fs::read(&stream).unwrap(), b"kept");
    }
}
