# LEO BOT CONNECTOR

Dashboard full-stack untuk membuat akun dan mengelola bot Telegram serta sesi WhatsApp berbasis Baileys. Frontend: React + Vite, Framer Motion, Lucide. Backend: Express + Socket.IO + Prisma + PostgreSQL (Prisma PostgreSQL JS adapter).

## Asset desain

- Font `frontend/public/fonts/AROMA.ttf` diunduh dari URL yang diberikan dan dipasang global melalui `@font-face`.
- Referensi `frontend/public/images/design-reference.jpg` tersimpan untuk dokumentasi dan acuan. UI mengadaptasi warna pastel, panel mengembang, rounded card, serta bayangan lembut; gambar tidak dipakai sebagai background.

## Menjalankan lokal

Persyaratan: Node.js 20+ (Baileys), PostgreSQL, dan npm. Prisma memakai adapter PostgreSQL JavaScript, sehingga client tidak bergantung pada binary query engine per platform.

1. Buat database PostgreSQL bernama `leo_connector`.
2. Salin `.env.example` menjadi `.env` di root project, lalu isi **hanya `DATABASE_URL`**. `JWT_SECRET` dan `ENCRYPTION_KEY` dibuat otomatis saat backend pertama kali jalan (disimpan di `backend/data/secrets.json`, jangan dibagikan/commit; hapus file ini = semua login dan token Telegram tersimpan tidak bisa dipakai lagi). Variabel lain (`API_PORT`, `CLIENT_URL`, `WHATSAPP_AUTH_DIR`, `NODE_ENV`) punya default dan boleh diisi manual jika perlu.
3. Untuk Telegram webhook dan akses QR dari perangkat lain, atur `PUBLIC_API_URL` (otomatis terisi di Railway/Render) ke URL HTTPS backend yang publik. Saat lokal, gunakan tunnel HTTPS milik sendiri. `CLIENT_URL` harus mencakup URL frontend.
4. Jalankan:

   ```sh
   npm install
   npm install --prefix frontend
   npm install --prefix backend
   npm run db:generate
   npm run db:migrate
   npm run dev
   ```

   Perintah migrasi membaca `.env` root melalui `dotenv-cli`. Backend membaca file root yang sama saat dijalankan.
5. Buka `http://localhost:5173`. API berjalan di `http://localhost:4000`.

Frontend dapat diarahkan ke API lain melalui `frontend/.env` (salin dari `frontend/.env.example`) dengan `VITE_API_URL=https://api.example.com`.

## Penggunaan

### Telegram

1. Buat bot dengan `@BotFather` lalu salin token.
2. Daftarkan akun di dashboard dan pilih **Add new bot → Telegram**.
3. Isi nama dan token. Backend memanggil `getMe`, mengenkripsi token AES-256-GCM, lalu memasang webhook HTTPS dengan secret token.
4. Status Connected hanya tercatat setelah webhook berhasil dipasang. Telegram memerlukan `PUBLIC_API_URL` HTTPS yang dapat dijangkau.
5. Perintah dasar: `/start`, `/help`, `/menu`, `/status`, `/info`. `/menu` menyertakan inline keyboard Help/Status/Info. Custom command dikelola dari Manage → Commands. Pesan fallback memakai pengaturan Auto-reply.

### WhatsApp QR

Pilih **Add new bot → WhatsApp → Scan a QR code**. Backend membuat socket Baileys, menyimpan auth state di `backend/data/whatsapp/<userId>/<session>`, dan mengirim QR autentikasi nyata lewat Socket.IO. Di ponsel buka WhatsApp → Perangkat tertaut → Tautkan perangkat. Biarkan dashboard terbuka; status berubah hanya ketika Baileys melaporkan koneksi terbuka.

### WhatsApp Pairing Code

Pilih **Use a pairing code**, masukkan nomor dengan kode negara (contoh `628123456789`), lalu salin kode yang dikirim dari Baileys. Di WhatsApp pilih Perangkat tertaut → Tautkan dengan nomor telepon. Kode tidak dibuat secara lokal oleh frontend.

Auth state WhatsApp adalah kredensial sensitif. Jangan bagikan atau commit direktori data. Gunakan volume disk persisten di hosting dan batasi akses filesystem.

## Konfigurasi dan deployment

- **Database:** siapkan PostgreSQL managed, set `DATABASE_URL`, lalu jalankan `npm run db:generate` dan `npm run db:migrate` saat proses build/release.
- **Backend:** deploy sebagai proses Node persisten (VM/container/worker), bukan fungsi serverless. Pasang semua variabel dari `.env.example`, HTTPS publik, persistent volume untuk direktori WhatsApp, dan URL yang stabil. Jalankan `npm start` dari `backend` atau `npm run start` dari root. Atur `CLIENT_URL` ke domain frontend.
- **Frontend:** deploy `frontend` sebagai static Vite site; build `npm run build` dari direktori frontend dan publish `frontend/dist`. Set `VITE_API_URL` ke origin backend.
- **Telegram:** domain backend harus HTTPS dan webhook perlu dapat diakses Telegram. Token BotFather wajib disediakan pemilik bot.
- **WhatsApp:** backend perlu proses panjang, filesystem persisten, dan koneksi jaringan keluar. Sesi perlu dipasangkan oleh pemilik akun WhatsApp melalui QR atau pairing code.

## Endpoint utama

- `POST /api/auth/license-login`, `GET /api/auth/me`, `POST /api/auth/logout`, `PUT /api/auth/profile`
- `GET /api/dashboard`, `GET|POST /api/bots`, `GET|DELETE /api/bots/:id`, `PUT /api/bots/:id/active`, `POST /api/bots/:id/disconnect`
- `POST /api/telegram/connect`, `POST /api/telegram/webhook/:botId`
- `POST /api/whatsapp/connect/qr`, `POST /api/whatsapp/connect/pairing`, `GET /api/whatsapp/:id/status`, `POST /api/whatsapp/:id/disconnect`
- `GET|PUT /api/bots/:id/settings`, `POST|DELETE /api/bots/:id/commands`, `POST /api/bots/:id/send`, `GET /api/logs`

API privat menggunakan `Authorization: Bearer <JWT>`. Socket.IO memeriksa JWT di handshake dan mengirim event hanya ke room `user:<id>`.

## Pemeriksaan dan batas konfigurasi

Dashboard, jumlah bot/pesan, daftar aktivitas, dan status bersumber dari PostgreSQL. Integrasi Telegram/WhatsApp tidak dapat diuji live tanpa URL backend publik, PostgreSQL aktif, token bot Telegram, dan pemindaian/pairing dari perangkat WhatsApp. Pada pemeriksaan di workspace ini, health endpoint dan respons validasi/auth tanpa database merespons benar; pendaftaran real memerlukan PostgreSQL (tidak aktif di lingkungan ini). Tidak ada preview yang dipublikasikan dari workspace ini.

## Menu Editor dan Command Manager

Menu Editor dan Command Manager memilih bot terlebih dahulu; setiap draft dan command terikat ke `Bot ID`. Menu memiliki konfigurasi draft dan snapshot published. Simpan draft tidak memengaruhi bot. **Publish / Apply to bot** menerapkan snapshot baru; **Reset draft** menyalin konfigurasi published terakhir kembali ke draft. Tombol menu memakai callback ID internal yang divalidasi server dan callback Telegram selalu dijawab.

WhatsApp memakai prefix per bot pada **Manage → Auto-reply** (`.`, `!`, `/`, `#`, prefix lain, atau kosong untuk tanpa prefix). Pilihan menu angka/nama hanya aktif selama dua menit setelah bot mengirim menu. Telegram tetap menerima webhook, memverifikasi secret token, lalu meneruskan update satu kali ke instance `node-telegram-bot-api` terisolasi per bot. Handler `onText()` tunggal membaca konfigurasi terbaru dari database tanpa menambah listener saat konfigurasi berubah.

Command custom dipublish per bot. Placeholder pesan yang didukung adalah `{pushName}`, `{username}`, `{number}`, `{botName}`, `{platform}`, `{date}`, `{time}`, `{args}`, `{command}`, dan `{prefix}`. Permission non-Public hanya berjalan bila ID owner bot diatur di environment backend:

```env
TELEGRAM_OWNER_ID=123456789
WHATSAPP_OWNER_ID=628123456789
```

Saat ID tidak tersedia, command yang bukan Public ditolak secara default. Periksa dokumentasi layanan sebelum memasang ID. Custom Action hanya menerima registry `PING`, `SHOW_MENU`, `SHOW_INFO`, dan `SHOW_STATUS`; tidak ada JavaScript mentah atau permintaan API ke alamat bebas. `IMAGE` dan `DOCUMENT` tersedia untuk Telegram melalui URL HTTPS saja. Pengiriman media jarak jauh WhatsApp belum diaktifkan. Tombol menu WhatsApp menggunakan fallback teks bernomor.

### Migrasi pembaruan

Jalankan migrasi deploy setelah backup database dan generate Prisma client:

```sh
npm run db:generate
npm run db:migrate
```

Migrasi menambah kolom command/prefix, konfigurasi menu JSON per bot, dan tabel template. Data command lama tetap ada dan platform/prefix lama ditentukan dari jenis bot terkait.

## Telegram licenses

Each Telegram bot can have an owner ID entered in **Add new bot → Telegram → Owner Telegram user ID**. Existing bot connections use `TELEGRAM_OWNER_ID` as a fallback. IDs are numeric; Telegram usernames are never used for authorization.

1. A user opens the bot in a private chat and presses **Start**. Only this private `/start` saves a subscriber and private chat ID.
2. The configured owner sends `/ckey`. In a group, credentials go only to the registered private chat. Replayed Telegram message IDs cannot create another license. License delivery failure revokes the undelivered record.
3. The recipient signs into the website, opens **License**, and submits the generated username and key.
4. The backend checks the hash, state and expiration, then assigns one license to that website account. The plaintext key is never saved or shown again.

Owner commands: `/listkey [page]`, `/checkkey USERNAME`, `/delkey USERNAME`, `/adddays USERNAME DAYS`, `/userlist [page]`. All use the numeric owner ID. `/ckey` is owner-only by default. Optional self-service is disabled unless `LICENSE_SELF_SERVICE=true`; its default limit is one license per Telegram user per bot per rolling 24 hours. Owner issuance has a default 100-per-day limit.

License migration: `backend/prisma/migrations/20261202000000_license_system`. Set `LICENSE_ADMIN_USER_IDS` to a comma-separated allowlist of website user IDs to enable the dashboard's license administration panel. Leaving it empty disables web administration while keeping each account's own license page.

Additional environment settings: `LICENSE_DEFAULT_DAYS` (365), `LICENSE_OWNER_DAILY_LIMIT` (100), `LICENSE_SELF_SERVICE` (false), `LICENSE_SELF_SERVICE_DAILY_LIMIT` (1), `LICENSE_ADMIN_USER_IDS` (empty). Run `npm run db:generate` and `npm run db:migrate` after setting `DATABASE_URL`.

### Tests and preview

Run the generator/hash checks with `npm test --prefix backend`, validate/generate Prisma with `npm run db:generate --prefix backend`, and build the UI with `npm run build --prefix frontend`. A database and real Telegram bot token are required to test registration, migrations, webhook delivery, and license activation end to end. The license activation endpoint is rate-limited to 10 requests per 15 minutes per client address. The legacy `request` peer is redirected to the maintained `@cypress/request` fork in `backend/package.json` overrides; `npm audit` reports zero vulnerabilities after installation.


## Login website dengan CKEY

Form email dan password website sudah dihapus. Pengguna masuk memakai username dan license key dari `/ckey` di Telegram. Saat pertama kali masuk, backend memvalidasi key, mengaktifkan license, lalu membuat atau menghubungkannya ke akun website. Akun lama tetap tersimpan; kolom email database menjadi opsional agar data lama tidak hilang, tetapi tidak lagi digunakan untuk login. Endpoint login email lama mengembalikan HTTP 410. License login dibatasi 10 percobaan per 15 menit per alamat klien.

## Vanta NET hero background

The landing page hero uses Vanta.js `NET`, with sage links (`#76b49f`) over the existing warm cream background (`#f8f7ef`). The Vanta and Three.js modules are dynamically imported only while the hero is visible. The effect is destroyed off-screen and on unmount; reduced-motion preferences and unavailable WebGL use the original static background. Three.js is pinned to r134 to match the Vanta reference setup. The canvas is decorative and never blocks links or buttons.

## Landing-page motion modules

The four supplied JavaScript files are integrated under `frontend/public/vendor/` and documented there with their source names and SHA-256 checksums. GSAP animates the landing heading through SplitText and reveals the feature cards through ScrollTrigger. The supplied Lenis-lite helper smooths mouse-wheel scrolling on that landing page and is driven by the GSAP ticker; its listeners, ticker callback, ScrollTriggers, and SplitText markup are cleaned up when the landing page unmounts. Touch scrolling remains native. Motion setup is skipped when `prefers-reduced-motion` is enabled. These scripts are served locally; the website makes no new third-party runtime requests for them. Run `npm test --prefix frontend` to test the Lenis-lite wheel and cleanup behavior.
