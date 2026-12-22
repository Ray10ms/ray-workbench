# Ray Workbench

**Unofficial frontend fork based on [T3 Code](https://github.com/pingdotgg/t3code).** This project is independent of T3 Tools, Inc. It is not endorsed or maintained by T3 Tools.

## Pasang di laptop Windows baru

Versi Ray Workbench ada di branch [feat/agent-workbench](https://github.com/Ray10ms/ray-workbench/tree/feat/agent-workbench). Branch `main` tetap mengikuti kode asal pada saat fork.

1. Siapkan Windows x64, Git for Windows, PowerShell 7, Microsoft Edge WebView2 Runtime, .NET Framework 4.8, dan aplikasi Codex. Sambungkan laptop ke internet.
2. Buka [Install Ray Workbench.cmd](https://github.com/Ray10ms/ray-workbench/blob/feat/agent-workbench/Install%20Ray%20Workbench.cmd) dan pilih **Download raw file**. Simpan di folder kosong sebelum menjalankannya. Pemasang akan mengambil branch ini jika dijalankan di luar checkout. Jika sudah punya checkout, jalankan file tersebut dari direktori utama repo.
3. Tunggu sampai proses build selesai. Pemasang memeriksa SHA-256 unduhan, memasang aplikasi di `%LOCALAPPDATA%\Programs\RayWorkbench` dan membuat shortcut **Ray Workbench** di Desktop. Instalasi lama tidak ditimpa.
4. Masuk ke akun Codex. Untuk Claude Code, jalankan `Login Claude Code.cmd` dari folder aplikasi. Buka ikon Desktop lalu tambahkan folder lewat **Add project**. Pairing aplikasi lokal berjalan otomatis.

GitHub menyimpan kode dan pemasang. Folder proyek lain, percakapan, pengaturan lokal, token, dan sesi login tidak ikut tersalin. Pindahkan atau clone setiap proyek secara terpisah. Hindari mengunggah profil aplikasi ke repo publik.

## Memakai Ray Workbench

**Chat** terbuka di tengah saat aplikasi dijalankan. Untuk melihat seluruh kontrol desktop, gunakan jendela selebar minimal 1.000 piksel CSS. Jendela sempit memakai panel ringkas bawaan.

1. Buka **Sessions** di kiri untuk memilih percakapan. Klik ikon folder **+** untuk menambahkan folder proyek. Satu proyek bisa punya beberapa sesi. Setiap sesi punya riwayat sendiri.
2. Pilih **Codex** atau **Claude Code** di atas chat. Jika agen terkunci pada sesi yang sedang berjalan, buat sesi baru untuk berganti agen. Robot kecil bergerak saat agen bekerja dan mengikuti pengaturan pengurangan gerak di sistem.
3. Klik **Explorer** untuk menelusuri folder aktif sambil tetap membaca chat. Membuka file akan mengaktifkan **Code**. Editor muncul di tengah, chat di kanan, dan **Terminal** di bawah editor. Geser batas chat untuk mengubah lebarnya atau klik dua kali untuk mengembalikannya.
4. Pilih **Chat** untuk kembali ke percakapan. Berpindah mode tidak menutup tab editor atau mematikan terminal. Hentikan proses terminal yang sudah tidak diperlukan.

## Agent dashboard

Open **Agents** to see the project, branch, model and status of each loaded, non-archived top-level thread. Select a row to open its conversation.

- **Needs input** collects approvals, questions and other requests, including those from subagents.
- **Issues** includes failures, provider limits and disconnected environments. A disconnected thread shows its last known description with an offline label.
- **Active** includes work in progress, connection attempts, waits and threads with running subagents.
- **Ready** shows threads with no current work or pending request.

Counts refer to threads. The dashboard groups subagents under their parent. It starts as a compact toolbar and remembers its expanded state separately on small and large screens. The standard light and dark themes use neutral editor surfaces and blue selection states. The web UI uses the existing server, permissions, provider integrations and terminal.

## Try the frontend

This branch includes a [Windows WebView2 host](packaging/ray-windows/README.md) and a customized web client. The upstream mobile and Electron apps are unchanged. For development, install the provider CLIs, sign in and make sure the server can find them on the PATH. See the setup guides for [Codex](https://t3.codes/docs/providers-codex) and [Claude Code](https://t3.codes/docs/providers-claude).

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
