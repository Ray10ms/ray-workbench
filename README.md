# Ray Workbench

**Unofficial frontend fork based on [T3 Code](https://github.com/pingdotgg/t3code).** This project is independent of T3 Tools, Inc. It is not endorsed or maintained by T3 Tools.

Ray Workbench puts a multi-agent dashboard above the chat. Open **Agents** to see the project, branch, model and status of each loaded, non-archived top-level thread. Select a row to open its conversation. Use **Files**, **Changes** and **Terminal** to inspect that thread’s workspace.

- **Needs input** collects approvals, questions and other requests, including those from subagents.
- **Issues** includes failures, provider limits and disconnected environments. A disconnected thread shows its last known description with an offline label.
- **Active** includes work in progress, connection attempts, waits and threads with running subagents.
- **Ready** shows threads with no current work or pending request.

Counts refer to threads. The dashboard groups subagents under their parent. It starts as a compact toolbar and remembers its expanded state separately on small and large screens. The standard light and dark themes use neutral editor surfaces and blue selection states. The web UI uses the existing server, permissions, provider integrations and terminal.

## Try the frontend

This branch customizes the web client. The native mobile apps and the desktop host are unchanged. To use a local agent, install its CLI, sign in and make sure the server can find it on the PATH. See the setup guides for [Codex](https://t3.codes/docs/providers-codex) and [Claude Code](https://t3.codes/docs/providers-claude).

Install [Vite+](https://viteplus.dev/guide/) and use a fresh checkout. On Windows, `core.longpaths` allows Git to check out the longest paths.

```sh
git clone -c core.longpaths=true --branch feat/agent-workbench --single-branch --depth 1 https://github.com/Ray10ms/ray-workbench.git
cd ray-workbench
vp i
vp run dev
```

Use the pairing link printed by the dev runner. For an existing compatible desktop installation, run `vp run dev:web` instead and select **View → Use Custom Frontend…** with its local URL. Only load a checkout you trust. The frontend inherits desktop access to conversations, environments and commands. **View → Restore Bundled Frontend** switches back.

See the [setup guide](docs/operations/00_development.md), [custom frontend instructions](docs/user/custom-frontends.md) and [upstream documentation](docs/user/README.md). The upstream documentation describes the original project. Before distributing a custom build, review remaining upstream assets and platform-specific branding under the [trademark policy](TRADEMARK.md).

## License

The upstream source is distributed under the [MIT license](LICENSE). Copyright © 2026 T3 Tools Inc. Third-party notices remain in [third-party-licenses](third-party-licenses).
