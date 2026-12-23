"""Two-way, non-deleting file exchange for one dedicated Ray Workbench folder."""

import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import threading
import time
from contextlib import contextmanager

HOME = Path(__file__).resolve().parent
MAX_FILE = 16 * 1024 * 1024
MAX_TOTAL = 128 * 1024 * 1024
MAX_ENTRIES = 2000
PROTOCOL = "ray-share-1"
WINDOWS = os.name == "nt"
EXCLUDE = re.compile(
    r"(?i)^(?:node_modules|__pycache__|venv|system volume information|windows|appdata|"
    r"program files(?: \(x86\))?|programdata|desktop\.ini|thumbs\.db|"
    r"con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)|"
    r"(?:^|[ ._-])(?:credentials?|secrets?|passwords?|access[_-]?tokens?|tokens?|"
    r"api[_-]?keys?|authorized_keys|known_hosts|id_(?:rsa|dsa|ecdsa|ed25519)|auth|cookies?|"
    r"private[_-]?keys?|env)(?:[ ._-]|$)|"
    r"~[0-9]|\.(?:pem|key|kdbx?|pfx|p12|ppk|jks|sqlite3?|db|lnk|url|scf|exe|msi|scr|hta|dll|cpl)$"
)
SENSITIVE = re.compile(
    rb"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|"
    rb"(?:sk-(?:ant-)?[a-zA-Z\d_-]{24,}|github_pat_[A-Za-z0-9_]{22,}|gh[pousr]_[A-Za-z0-9]{30,})|"
    rb"(?i:(?:password|client_secret|api[_-]?key|(?:access|refresh)[_-]?token)"
    rb"""["']?\s*[:=]\s*["']?[^\s"'\x24{]{6})"""
)


def require(test):
    if not test:
        raise ValueError("Invalid or stale file exchange")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def allowed(name):
    if not isinstance(name, str) or len(os.fsencode(name)) > 220 or name.count("/") > 11:
        return False
    return all(
        part and not part.startswith((".", " ", "~", "$")) and not part.endswith((" ", "."))
        and not re.search(r'[\x00-\x1f<>:"\\|?*\ud800-\udfff]', part)
        and not EXCLUDE.search(part)
        for part in name.split("/")
    )


def regular(info, directory=False):
    return (
        (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1)
        and not getattr(info, "st_file_attributes", 0) & (
            stat.FILE_ATTRIBUTE_REPARSE_POINT | stat.FILE_ATTRIBUTE_HIDDEN | stat.FILE_ATTRIBUTE_SYSTEM
        )
    )


@contextmanager
def parent(root, name, create=False):
    """Pin the Linux directory so swapping it for a symlink cannot redirect a write."""
    require(allowed(name) and root.is_absolute() and root != root.parent)
    folder, fd = root, None
    parts = name.split("/")
    try:
        if WINDOWS:
            require(regular(root.lstat(), True) and root.resolve(strict=True) == root)
        else:
            flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
            fd = os.open(root, flags)
            folder = Path(".")
        for component in parts[:-1]:
            child = folder / component
            if create:
                try:
                    os.mkdir(child, mode=0o770, dir_fd=fd)
                except FileExistsError:
                    pass
            if WINDOWS:
                require(regular(child.lstat(), True))
                folder = child
            else:
                next_fd = os.open(child, flags, dir_fd=fd)
                os.close(fd)
                fd = next_fd
        yield folder / parts[-1], fd
    finally:
        if fd is not None:
            os.close(fd)


def load(path, fd):
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    before = os.stat(path, dir_fd=fd, follow_symlinks=False)
    require(regular(before) and before.st_size <= MAX_FILE)
    with os.fdopen(os.open(path, flags, dir_fd=fd), "rb") as stream:
        require(os.path.samestat(before, os.fstat(stream.fileno())))
        data = stream.read(MAX_FILE + 1)
        after = os.fstat(stream.fileno())
        require(before.st_mtime_ns == after.st_mtime_ns and before.st_size == len(data) == after.st_size)
        require(not SENSITIVE.search(data))
        return data


def read(root, name, expected):
    with parent(root, name) as (path, fd):
        data = load(path, fd)
        require(digest(data) == expected)
        return data


def write(root, name, data, expected):
    require(len(data) <= MAX_FILE and not SENSITIVE.search(data))
    with parent(root, name, True) as (path, fd):
        temp = path.with_name(".ray-" + secrets.token_hex(12))
        output = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o660, dir_fd=fd)
        try:
            with os.fdopen(output, "wb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            if expected is None:
                # Exclusive creation, including when a file appeared during transport.
                os.link(temp, path, src_dir_fd=fd, dst_dir_fd=fd)
            else:
                require(digest(load(path, fd)) == expected)
                os.replace(temp, path, src_dir_fd=fd, dst_dir_fd=fd)
        finally:
            try:
                os.unlink(temp, dir_fd=fd)
            except FileNotFoundError:
                pass


def scan(root):
    files = {}
    pending = [""]
    seen = total = skipped = 0
    while pending:
        prefix = pending.pop()
        with parent(root, prefix + "x") as (path, fd):
            with os.scandir(path.parent if WINDOWS else fd) as entries:
                for entry in entries:
                    seen += 1
                    require(seen <= MAX_ENTRIES)
                    name = prefix + entry.name
                    if not allowed(name):
                        skipped += 1
                        continue
                    try:
                        info = entry.stat(follow_symlinks=False)
                        if regular(info, True):
                            require(allowed(name + "/x"))
                            pending.append(name + "/")
                            continue
                        # Windows DirEntry.stat() reports zero links. load() checks os.stat().
                        data = load(path.parent / entry.name, fd)
                    except (OSError, ValueError):
                        skipped += 1
                        continue
                    total += len(data)
                    require(total <= MAX_TOTAL)
                    files[name] = [digest(data), len(data)]
    return files, skipped


def send(stream, packet, data=b""):
    stream.write(json.dumps(packet, separators=(",", ":")).encode("ascii") + b"\n")
    stream.write(data)
    stream.flush()


def receive(stream, limit=4096):
    line = stream.readline(limit + 1)
    require(len(line) <= limit and line.endswith(b"\n"))
    return json.loads(line)


def payload(stream, sha, size):
    require(type(size) is int and 0 <= size <= MAX_FILE)
    data = stream.read(size)
    require(len(data) == size and digest(data) == sha)
    return data


def serve(root, source, target):
    require(not os.environ.get("SSH_ORIGINAL_COMMAND"))
    if not WINDOWS:
        import signal
        signal.alarm(180)
        os.umask(0o007)
    files, skipped = scan(root)
    send(target, [PROTOCOL, files, skipped])
    volume = sum(size for _, size in files.values())
    transferred = 0
    for _ in range(3 * MAX_ENTRIES + 1):
        request = receive(source)
        if request == ["done"]:
            send(target, ["ok"])
            return
        op, name, sha, size = request
        require(allowed(name) and type(size) is int and 0 <= size <= MAX_FILE)
        transferred += size
        require(transferred <= 2 * MAX_TOTAL)
        if op == "get":
            require(files.get(name) == [sha, size])
            send(target, ["ok"], read(root, name, sha))
        else:
            require(op == "put")
            data = payload(source, sha, size)
            old = files.get(name)
            volume += size - (old[1] if old else 0)
            require(volume <= MAX_TOTAL and (old or len(files) < MAX_ENTRIES))
            write(root, name, data, old[0] if old else None)
            files[name] = [sha, size]
            send(target, ["ok"])
    raise ValueError("Too many requests")


def sync(root, previous, source, target):
    version, remote, skipped = receive(source, 4 * 1024 * 1024)
    require(version == PROTOCOL and isinstance(remote, dict) and len(remote) <= MAX_ENTRIES)
    require(type(skipped) is int and 0 <= skipped <= MAX_ENTRIES)
    total = 0
    for name, (sha, size) in remote.items():
        require(allowed(name) and re.fullmatch("[a-f0-9]{64}", sha))
        require(type(size) is int and 0 <= size <= MAX_FILE)
        total += size
    require(total <= MAX_TOTAL)
    local, excluded = scan(root)
    names = sorted(set(local) | set(remote))
    require(len(names) == len({name.casefold() for name in names}))
    require(len(names) <= MAX_ENTRIES)
    require(sum(max(local.get(n, [None, 0])[1], remote.get(n, [None, 0])[1]) for n in names) <= MAX_TOTAL)
    state = {}
    counts = {"upload": 0, "download": 0, "konflik": 0, "dilewati": skipped + excluded}

    def put(name, data):
        sha = digest(data)
        send(target, ["put", name, sha, len(data)], data)
        require(receive(source) == ["ok"])
        remote[name] = [sha, len(data)]
        counts["upload"] += 1

    for name in names:
        key = digest(name.encode())
        old = previous.get(key)
        left = local[name][0] if name in local else None
        right = remote[name][0] if name in remote else None
        if left == right:
            state[key] = left
            continue
        if (not left or not right) and old == (left or right):
            # A deletion is local. Do not re-create the file until the surviving copy changes.
            state[key] = old
            continue
        if not right or (left and right == old):
            put(name, read(root, name, left))
            state[key] = left
            continue
        if left and left != old:
            # Keep both edits on both machines. The original name follows the VPS.
            path = Path(name)
            conflict = path.with_name(f"{path.stem} (konflik laptop {left[:12]}){path.suffix}").as_posix()
            if not allowed(conflict):
                conflict = f"konflik laptop {key[:12]} {left[:12]}"
            copy = read(root, name, left)
            if conflict not in local:
                write(root, conflict, copy, None)
                local[conflict] = [left, len(copy)]
            else:
                require(local[conflict][0] == left)
            if conflict not in remote:
                put(conflict, copy)
            else:
                require(remote[conflict][0] == left)
            state[digest(conflict.encode())] = left
            counts["konflik"] += 1
        size = remote[name][1]
        send(target, ["get", name, right, size])
        require(receive(source) == ["ok"])
        write(root, name, payload(source, right, size), left)
        local[name] = [right, size]
        state[key] = right
        counts["download"] += 1
    send(target, ["done"])
    require(receive(source) == ["ok"])
    return state, counts


def ssh(config):
    host, port = config["host"], int(config["port"])
    require(re.fullmatch("[A-Za-z0-9][A-Za-z0-9.:-]*", host) and 0 < port < 65536)
    options = [
        "BatchMode=yes", "IdentitiesOnly=yes", "IdentityAgent=none",
        "HostKeyAlias=ray-monitor-sink", "StrictHostKeyChecking=yes",
        'UserKnownHostsFile="' + (HOME / "known_hosts").as_posix() + '"',
        "ConnectTimeout=12", "ServerAliveInterval=20", "ServerAliveCountMax=2", "LogLevel=ERROR",
    ]
    return [
        str(Path(os.environ["SystemRoot"]) / "System32/OpenSSH/ssh.exe"),
        "-F", "none", "-T", "-p", str(port), "-l", "rayshare", "-i", str(HOME / "sync"),
        *(item for option in options for item in ("-o", option)), host,
    ]


def exchange():
    config = json.loads((HOME / "config.json").read_text(encoding="utf-8-sig"))
    root = Path(config["folder"])
    require(root.is_absolute() and root.is_dir() and HOME != root and root not in HOME.parents)
    state = HOME / "state.json"
    previous = json.loads(state.read_text("ascii")) if state.exists() else {}
    with subprocess.Popen(ssh(config), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW) as child:
        timer = threading.Timer(165, child.kill)
        timer.start()
        try:
            new, counts = sync(root, previous, child.stdout, child.stdin)
            child.stdin.close()
            require(child.wait(timeout=10) == 0)
        finally:
            timer.cancel()
            if child.poll() is None:
                child.kill()
    if new != previous:
        temp = HOME / "state.new"
        temp.write_text(json.dumps(new), encoding="ascii")
        temp.replace(state)
    return "OK " + " | ".join(f"{k} {v}" for k, v in counts.items())


def client(loop):
    import msvcrt
    with (HOME / "sync.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            return 0 if loop else 2
        while not (HOME / "pause").exists():
            try:
                message = exchange()
            except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
                message = "Tertunda. Periksa koneksi, izin, batas ukuran, atau konflik nama."
            (HOME / "status.txt").write_text(time.strftime("%Y-%m-%d %H:%M:%S ") + message, "ascii")
            if not loop:
                return int(not message.startswith("OK"))
            time.sleep(25)
    return 0


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--serve":
            serve(Path(sys.argv[2]), sys.stdin.buffer, sys.stdout.buffer)
        elif sys.argv[1:] in (["--once"], ["--loop"]):
            sys.exit(client(sys.argv[1] == "--loop"))
        else:
            sys.exit(2)
    except Exception:
        # A remote error must never disclose paths, names or payloads in a log.
        sys.exit(1)
