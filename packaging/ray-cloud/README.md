# Ray Cloud

Home and global New open **Ray VPS → Ray Cloud**. The client identifies the shared folder by its mount path on Ray VPS, falling back to a unique project named Ray Cloud if the path changes. Hermes remains the agent name. An explicit project action can still start a session on **Ray Laptop**. Existing sessions and unsent drafts stay where they were created.

## What runs on the VPS

- The Hermes Docker volume contains the project at `/opt/data/ray-workbench`. Claude Code opens the same directory through `/var/lib/ray-workbench/projects/Hermes`. The Windows file exchange has a separate view at `/var/lib/ray-share/Cloud`. The three paths must have the same inode.
- `ray-cloud-space.service` runs `/usr/local/lib/ray-cloud/mount-space.py` before the Workbench server. It requires Linux idmapped mounts, a Docker data volume with a project owned by UID and GID 10000, and a root-owned `/etc/ray-cloud-volume` containing the host path of that Docker data volume. It refuses to cover nonempty directories. Preserve the volume when moving or replacing the container.
- The dedicated `rayshare` SSH account uses a root-owned home, a locked password and a public key restricted to `restrict,command="/usr/bin/python3 -I /usr/local/lib/ray-cloud/share.py --serve /var/lib/ray-share/Cloud"`. Keep shell access and port forwarding disabled for that key.
- Two systemd services provide optional Android alerts. `ray-events` reads the Workbench database in read-only mode. It writes a short status feed in `/run/ray-events`. The separate `raypush` account runs `ray-push` and only needs the feed, the local session validation endpoint and outbound Web Push. The private HTTPS origin goes in `/etc/ray-push.conf` as `RAY_ORIGIN` without a trailing slash. The sender uses `pywebpush==2.5.0` in `/opt/ray-push/venv`. Its keys and subscriptions stay in `/var/lib/ray-push`.
- The private Tailscale Serve listener routes `/ray-push` to `http://127.0.0.1:46496`. Serve `sw.js` from that route. Include `ray-notify.js` as a deferred script on the VPS client only. Android Chrome must grant notification permission. No messages, file names, or approval content are included in the push payload.

## Windows

The desktop launcher starts only helpers installed in the user's Startup folder. The file helper uses a pinned SSH host, a dedicated identity and an existing empty local folder. Store the client copy of `share.py`, `sync` private key, `known_hosts` (alias `ray-monitor-sink`) and `config.json` with `host`, `port`, and `folder` under `%LOCALAPPDATA%\RayWorkbench\Share`. Pair each new laptop with its own restricted key. Run `start-share.ps1` once after pairing.

Only put files meant for the VPS in **Ray Cloud**. Deletions are local, conflicting edits keep both versions, and the scanner excludes hidden files, symlinks and common credential names. The filter cannot identify every secret. Limits are 16 MiB per file, 128 MiB total and 2,000 entries. To pause the helper create an empty `pause` file next to `share.py`. Check the last result in `status.txt`.

## Checks

Run `python -I -B test_share.py` on both platforms and `/opt/ray-push/venv/bin/python -I -B test_push.py` on the VPS from this directory. These tests use local temporary files and a mock push endpoint. Never commit the paired device profiles, SSH identities, VAPID keys or runtime state.
