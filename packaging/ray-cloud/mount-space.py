"""Expose the existing Hermes working directory with a separate UID for each app."""
import os
from pathlib import Path
import pwd
import stat
import subprocess
import tempfile

SOURCE = Path("/opt/data/ray-workbench")
DESTINATIONS = {
    "rayworkbench": Path("/var/lib/ray-workbench/projects/Hermes"),
    "rayshare": Path("/var/lib/ray-share/Cloud"),
}


def open_dir(path):
    fd = os.open("/", os.O_DIRECTORY)
    for part in path.parts[1:]:
        child = os.open(part, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
        os.close(fd)
        fd = child
    return fd


def expose(root, target, user):
    dest = open_dir(target)
    try:
        src, dst = os.fstat(root), os.fstat(dest)
        account = pwd.getpwnam(user)
        if not os.path.samestat(src, dst):
            if os.listdir(dest):
                raise RuntimeError("Refusing to cover an occupied directory")
            ids = f"u:{src.st_uid}:{account.pw_uid}:1 g:{src.st_gid}:{account.pw_gid}:1"
            # libmount must reopen the mapped target by path. Use a root-private
            # staging area, then bind the result onto the pinned destination.
            tmp = tempfile.mkdtemp(dir="/run", prefix="ray-mount-")
            try:
                subprocess.run(
                    ["mount", "--no-canonicalize", "-o", "bind,nosuid,nodev,X-mount.idmap=" + ids,
                     f"/proc/self/fd/{root}", tmp], pass_fds=(root,), check=True,
                )
                try:
                    subprocess.run(["mount", "--no-canonicalize", "--bind", tmp,
                                    f"/proc/self/fd/{dest}"], pass_fds=(dest,), check=True)
                finally:
                    subprocess.run(["umount", tmp], check=True)
            finally:
                os.rmdir(tmp)
        info = target.stat(follow_symlinks=False)
        if not os.path.samestat(src, info) or info.st_uid != account.pw_uid:
            raise RuntimeError("Unexpected mapping")
    finally:
        os.close(dest)


if __name__ == "__main__":
    volume = Path("/etc/ray-cloud-volume").read_text().strip()
    if not volume.startswith("/var/lib/docker/volumes/") or not volume.endswith("/_data"):
        raise ValueError("Expected a Docker data volume")
    root = open_dir(Path(volume) / SOURCE.relative_to("/opt/data"))
    try:
        st = os.fstat(root)
        if st.st_uid != 10000 or st.st_gid != 10000 or not stat.S_ISDIR(st.st_mode):
            raise ValueError("Unexpected Hermes workspace")
        for name, folder in DESTINATIONS.items():
            expose(root, folder, name)
    finally:
        os.close(root)
