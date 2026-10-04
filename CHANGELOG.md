# 📜 CHANGELOG — Project Zenith Bots

Changelog induk untuk **dua** codebase di workspace ini. Setiap perubahan di
salah satu atau kedua bot dicatat di sini agar mudah ditelusuri.

| Komponen | Path | Peran |
|---|---|---|
| 🤖 **GMARBINI** | `GMARBINI Discord-bot/` | Bot Discord (Zenith Genesis Society [ZGSX]) + **Bridge API** (Flask) |
| 📱 **GMAROKEZ** | `GMAROKEZ Whatsapp-bot/` | Bot WhatsApp (Baileys) — **konsumen** Bridge API |

### Arsitektur singkat

```
📱 GMAROKEZ (WhatsApp)  ──HTTP POST──▶  🤖 GMARBINI Bridge API (Flask :8080)
   .dc-profile / .dc-inventory ...             │
                                               ▼
                                        SQLite (player_state)
                                     SATU-SATUNYA sumber data
```

> **Mode Read-Only (Opsi A).** Bot WA hanya *membaca* lewat bridge.
> Tidak ada write balik ke WA, sehingga mustahil terjadi koin ganda.
> Lihat `GMARBINI Discord-bot/ARCHITECTURE-BRIDGE.md`.

---

# 📜 CHANGELOG — Project Zenith Bots

Changelog induk untuk **dua** codebase di workspace ini. Setiap perubahan di
salah satu atau kedua bot dicatat di sini agar mudah ditelusuri.

| Komponen | Path | Peran |
|---|---|---|
| 🤖 **GMARBINI** | `GMARBINI Discord-bot/` | Bot Discord (Zenith Genesis Society [ZGSX]) + **Bridge API** (Flask) |
| 📱 **GMAROKEZ** | `GMAROKEZ Whatsapp-bot/` | Bot WhatsApp (Baileys) — **konsumen** Bridge API |

### Arsitektur singkat

```
📱 GMAROKEZ (WhatsApp)  ──HTTP POST──▶  🤖 GMARBINI Bridge API (Flask :8080)
   .dc-profile / .dc-inventory ...             │
                                               ▼
                                        SQLite (player_state)
                                     SATU-SATUNYA sumber data
```

> **Mode Read-Only (Opsi A).** Bot WA hanya *membaca* lewat bridge.
> Tidak ada write balik ke WA, sehingga mustahil terjadi koin ganda.
> Lihat `GMARBINI Discord-bot/ARCHITECTURE-BRIDGE.md`.

---

## [v1.6.1] - 2026-10-04 - Fix `forbidden` (403) Saat Kirim Pesan

Bot sempat spam `unhandledRejection: Error: forbidden` tiap kali mencoba
kirim pesan ke grup yang tidak boleh dia kirimi. Bot tetap hidup, tapi log
penuh dan fitur seperti `.welcomer` diam-diam mati.

**Added**
- `src/lib/safeSend.js` - pembungkus `sock.sendMessage` yang TIDAK PERNAH
  melempar exception:
  - error **permanen** (`403 forbidden`, `404 item-not-found`, `410 gone`,
    `not-authorized`) -> dicatat sekali per JID, lalu JID di-skip selama
    **10 menit** (bisa direset via `safeSend.reset()`);
  - error **transien** (timeout, `429`, `socket hang up`) -> dicatat sebagai
    warning tapi TIDAK memblokir JID, jadi tetap bisa dicoba lagi;
  - log dibatasi 8 baris/menit supaya tidak membanjiri terminal.
  - `sendText(sock, jid, text, opts)` - `opts` (mis. `mentions`) disatu ke
    payload, bukan jadi argumen ketiga `sendMessage`.

**Fixed**
- `index.js:270` - welcomer memanggil `sock.sendMessage` **tanpa** `try/catch`
  di dalam async event handler. Inilah sumber `unhandledRejection` yang
  terlihat di log. Sekarang lewat `sendText`.
- `.welcomer` kirim sapaan ganda - listener bawaan di `index.js` mengirim
  sapaan default **tanpa** memeriksa `g.welcomerOn`, padahal
  `handleParticipantUpdate` sudah mengirim template sendiri. Sekarang
  sapaan bawaan hanya jalan kalau `.welcomer sapa` belum dipakai.
- `logCrash()` di `index.js` - error "chat ditutup" kini masuk kategori
  warning, bukan `console.error` dengan stack trace penuh.

**Changed**
- `src/handler.js` - `ctx.reply` / `ctx.replyQuote` / `ctx.replyTo` sekarang
  lewat `safeSend`. Satu titik ini menutup **semua** command sekaligus.

**Verified**
- `test-safesend.js` (baru, `npm run test:safesend`): **30 lulus, 0 gagal**.
- Reproduksi crash (50 pesan ke 5 grup yang semuanya 403):
  `unhandledRejection: 0`, `sendMessage` dipanggil **5x** (bukan 50x).
- Regresi: gmarokez OK, ai 235 OK, menu-ai 97 OK, protection 70 OK,
  utility 123 OK, rbac 18 OK, identity 43 OK, admin 82 OK, hooks 149 OK,
  extras 86 OK, king-handler 18 OK.

> **Catatan.** `forbidden` bukan error kode - itu jawaban WhatsApp saat bot
> dikeluarkan dari grup, bukan admin di grup yang membatasi pesan, atau
> chat-nya ditutup owner. Perbaikannya adalah *berhenti mencoba* dengan
> rapi, bukan memaksa kirim. Kalau log masih muncul, cek di grup itu:
> sudah promote bot jadi admin?

---

## [v1.6.0] — 2026-10-03 · Groq GPT-OSS + Persona Waifu + Chat Anti-Kaku

Provider AI diganti ke **Groq `openai/gpt-oss-120b`**, persona bertambah 5
anime cewek (total **35**), dan gaya chat rewritten supaya balasan tidak
lagi terasa kaku dan membatasi diri.

### 📱 GMAROKEZ (WhatsApp Bot)

**Changed**
- **Provider utama: Groq `openai/gpt-oss-120b`** (`.env`):
  - `GROQ_API_KEY` diisi key Groq baru, `GROQ_MODEL=openai/gpt-oss-120b`,
    `GROQ_REASONING_EFFORT=low` (baru).
  - Urutan fallback jadi **Groq → Gemini → OpenRouter → NIM**.
  - `callGroq()` sekarang mengirim `reasoning_effort` (hanya untuk model
    gpt-oss), `top_p`, dan minimal `GROQ_MIN_TOKENS = 1400`. Tanpa ini
    seluruh token habis untuk berpikir dan `content` keluar `null`.
  - Fallback ke `message.reasoning` bila `content` kosong, plus pesan
    error jelas saat `finish_reason === "length"`.
  - Timeout Groq dinaikkan 25s → 45s (model reasoning lebih lambat).
  - `ask()` menerima `prefer: 'openrouter'` agar urutan tetap bisa dipaksa.
- **Gaya chat anti-kaku** (`CHAT_STYLE` di `src/lib/aiService.js`):
  - Setiap aturan keras `Maksimal 2-3 kalimat.` di 30 persona lama
    **dihapus**; digantikan `Panjang menyesuaikan obrolan.`
  - `CHAT_STYLE` ditempel di `systemFor()`: panjang ikut topik, larangan
    markdown/bullet, variasi pembuka, boleh emoji + sisipan gaul
    (`wkwk`, `gpp`, `anjay`), reaksi dulu sebelum isi, 1 pertanyaan balik
    per 2-3 balasan, dan prohibition mengarang fakta.
  - `systemForStrict()` disediakan untuk command yang butuh format tetap.
- **Blok `ANTI-HALUSINASI` di `CHAT_STYLE`**: Groq GPT-OSS cenderung
  mengarang build/versi/skill saat medianya ambigu. Sekarang model
  wajib tanya dulu dalam satu kalimat ("Game yang mana nih?") sebelum
  menjawab, dan dilarang menyebut patch/build/stat yang tidak yakin.
- `availableProviders()` sekarang **sejalan dengan chain `ask()`**
  (Groq -> Gemini -> OpenRouter -> NIM); sebelumnya urutannya beda
  sehingga menu menampilkan provider yang tidak dipakai duluan.
  Pesan `no_api_key` juga diubah: `GROQ_API_KEY` disebut sebagai utama.
- `.ai` sekarang `maxTokens: 700` + `temperature: 1` (dari 500/0.9).
- Footer `.menu` memakai `TERMS_REF` lagi (href S&K + kredit
  "Created by Sir-Nalole" ikut tampil), fixing 2 assertion di
  `test-protection.js` yang sejak sebelumnya gagal.

**Added**
- **5 persona ANIME waifu** (kategori anime 10 → 15, total 30 → 35):
  - `kotori` — Itsuka Kotori (Maou 2096): lembut & perhatian.
  - `emilia` — Re:Zero: polos, mudah salah langkah.
  - `megumin` — KonoSuba: chuuni teriak "Explosion!", labil di belakang.
  - `alya` — Oshi no Ko: cerewet, sok cool, ngomong campur 3 bahasa.
  - `takina` — Lycoris Recoil: sniper cool, tapi gugup di dalam.
- `aiService.stripMarkdown(text)` — membuang `**bold**`, `*miring*`,
  `__tebal__`, heading, dan blok ``` dari balasan chat. Sengaja TIDAK
  membuang list/nomor supaya `.sidang` dan `.rekap` tetap utuh.
- Alias baru (waifu): `maou`/`itsuka` -> kotori, `rezero` -> emilia,
  `konosuba`/`explosion` -> megumin, `oshinoko`/`akane` -> alya,
  `lycoris`/`inuyasaki` -> takina.

**Tested**
- Uji live ke Groq GPT-OSS: 4 persona (`default`, `dante`, `megumin`,
  `takina`) membalas 0.7–1.4 detik, nada tiap persona terbedakan.
- Uji live anti-hallusinasi: 3 pertanyaan game/anime ambigu ("build dia
  itu damage-nya gede gak?") -> model balik nanya, bukan mengarang.
- Regresi penuh: **26 suite / 1.480 test / 0 gagal** (`test-ai` 235/0,
  `test-menu-ai` 97/0, `test-protection` 70/0). `node --check` bersih
  untuk `aiService.js`, `ai.js`, dan `gmarokez.js`.

---

## [v1.5.0] — 2026-10-03 · AI Persona 30 Mode (Anime + Game + Original)

Persona AI `GMAROKEZ` diperluas dari **5 → 30 mode**, dikelompokkan dalam
empat kategori supaya `.aimode` tetap muat di WhatsApp.

### 📱 GMAROKEZ (WhatsApp Bot)

**Added**
- **10 persona ANIME** — `naruto`, `sasuke`, `goku`, `vegeta`, `luffy`,
  `saber`, `tanjiro`, `gojo`, `zoro`, `levi`.
- **10 persona GAME** — `dante` dan `vergil` (Devil May Cry), plus
  `kratos` (God of War), `ryu` (Street Fighter), `sonic`, `mario`,
  `link` (Zelda), `pikachu` (Pokemon), `masterchief` (Halo),
  `tarnished` (Elden Ring).
- **5 persona ORIGINAL** karya sendiri — `kacap` (kacamata pelindung),
  `barista` (analogi seduh kopi), `wokeup` (bangunin jam 3 pagi),
  `puppy` (anjing peliharaan), `tekosi` (tetangga sepuh).
- `aiService.resolvePersona()` + `normalizePersonaKey()` di
  `src/lib/aiService.js`: nama yang diketik user dinormalisasi
  (spasi/underscore/tanda baca dibuang) lalu dicocokkan ke alias dan
  prefix unik. `.aimode dmc`, `.aimode Master Chief`, `.aimode dant`
  semuanya ketemu persona yang benar.
- `PERSONA_ALIASES` — 17 alias (dmc/devilmaycry → dante,
  hadouken → ryu, bokap → bapack, zelda → link, halo → masterchief, dll).
- `aiService.PERSONA_CATS` + `personasByCat()` — pengelompokan
  `umum / anime / game / ori` untuk tampilan `.aimode`.
- `npm run test:menu` untuk menjalankan `scripts/test-menu-ai.js`.

**Changed**
- `.aimode` tanpa argumen menampilkan ringkasan 4 kategori (30 mode)
  beserta persona aktif, bukan lagi daftar panjang yang akan kena
  limit pesan.
- `.aimode <kategori>` (`anime`/`game`/`ori`/`umum`) menampilkan daftar
  persona kategori itu, otomatis dipecah 12 per pesan bila nanti
  persona bertambah banyak.
- `systemFor()` memakai `resolvePersona()`, jadi persona tak dikenal
  atau typo tidak lagi membuat request gagal — diam-diam jatuh ke
  persona default.
- Baris persona di `.menu` diambil dari `aiService` (kategori + jumlah)
  supaya tidak perlu diubah manual setiap kali persona bertambah.

**Fixed**
- Bug di `.rekap`: prompt sekretaris grup mati sebagai kode mati karena
  ada titik koma salah. Akibatnya `.rekap` diam-diam memakai prompt
  "hakim persidangan" dan mengabaikan persona aktif. Sekarang
  `system` = `systemFor(persona)` + instruksi rangkuman, dan persona
  benar-benar berlaku.
- Guard pagination di `.aimode`: `AIMODE_PAGE` (3500 karakter) sebagai
  batas aman satu pesan WhatsApp.

**Tests**
- `scripts/test-ai.js` — 193 lulus / 0 gagal. Sekarang menguji 30
  persona satu per satu, 4 kategori, 10 alias, prefix unik/ambigu,
  keunikan tiap prompt, batas panjang jawaban, isi prompt Dante &
  Vergil, `.aimode <kategori>`, dan alias saat ganti persona.
- `scripts/test-menu-ai.js` — 97 lulus / 0 gagal, termasuk assertion
  baru bahwa menu tidak lagi hardcode "5 persona".
- Regresi 20 suite tetap hijau (semua exit 0).

---## [v1.4.0] — 2026-10-02 · AI Lab (NVIDIA NIM) & Persona Switcher

Sembilan command AI baru dengan fallback berantai
NVIDIA NIM (Nemotron-3-Super-120B) -> Groq -> Gemini.
Total command bot: 82 -> 94.

### 📱 GMAROKEZ (WhatsApp Bot)

**Added**
- `src/lib/aiService.js` — klien AI multi-provider. Semua pakai
  `requestJson` (native fetch), tanpa axios dan tanpa SDK OpenAI.
  Chain: NIM -> Groq -> Gemini, otomatis pindah kalau provider gagal.
- `src/lib/chatHistory.js` — buffer chat grup **hanya di RAM**:
  maks 60 pesan/grup, TTL 3 jam, maks 40 grup. Dipakai `.rekap`,
  `.sidang`, `.cekhalu`.
- `src/commands/ai.js` — 9 command:
  - `.ai` / `.ask` — chat bebas dengan persona aktif
  - `.aimode` — ganti persona (`default`/`tsundere`/`bapack`/`gamer`/`intel`)
  - `.rekap` / `.summary` — ringkasan chat grup (grup only)
  - `.sidang` —-trial kocak dua member (grup only)
  - `.translate` / `.gaul` — translate & decoder slang
  - `.cekhalu` — analisis gaya chat (grup only)
- `scripts/test-ai.js` — 94 test (`npm run test:ai`), stub fetch,
  tidak memanggil API sungguhan.
- Hook `chatHistory.record()` di `index.js` (`messages.upsert`) supaya
  `.rekap` punya data.
- Blok menu `*🤖 AI LAB (NVIDIA NIM)*` dan baris status AI di `.info`.
- `NIM_API_KEY` + `NIM_MODEL` di `.env.example`.

**Security**
- **Tidak ada command yang bisa menampilkan raw history.** Command AI
  hanya MERINGKAS lewat AI; tidak ada `.rawchat` atau sejenisnya.
- Histori tidak pernah ditulis ke disk, hanya RAM, dan kadaluarsa 3 jam.
- Persona grup hanya bisa diubah owner (`isOwner` check).
- `.sidang` dan `.cekhalu` memakai proteksi creator yang sama dengan
  `.roastwa`: pencipta punya imunitas, dicek sebelum request AI dikirim.
  Diuji juga untuk `.sidang` di posisi 1 maupun posisi 2.
- API key di-mask (`nvapi-***`) kalau muncul di pesan error yang
  dicetak ke log.
- Prompt dan konteks dipotong (`MAX_SYSTEM` 2000, `MAX_USER` 12000
  karakter) supaya tidak mengirim data berlebihan ke pihak ketiga.

**Notes**
- `src/services/ai.js` pada draft tidak dipakai — folder `src/services/`
  tidak ada di codebase ini. Semua modulberada di `src/lib/` sesuai
  konvensi yang sudah dipakai (api.js, state.js, sticker.js, dll).
- Memakai `crypto` bawaan Node untuk `.rekap` (tidak perlu dependency).
- `.rekap` hanya punya data 3 jam terakhir karena bot tidak
  menyimpan histori ke disk. Kalau butuh rekap harian, perlu modul
  persistensi terpisah (mis. append-only log per grup).
- **Status NVIDIA NIM saat ini: HTTP 403.** Kode sudah benar (endpoint,
  header Bearer, skema body OpenAI-compatible) — key dari dashboard
  perlu diverifikasi/diaktifkan dulu. Fallback Groq/Gemini sudah
  disiapkan, jadimengisiisi satu key langsung jalan.

---

## [v1.3.0] — 2026-10-02 · Creator Tools & Group Utilities

Tujuh fitur baru untuk GMAROKEZ, mengikuti pola command yang sudah ada
(`commands[nama](ctx)`) — bukan pola `execute(sock, msg, args)`.

### 📱 GMAROKEZ (WhatsApp Bot)

**Added**
- `src/lib/sticker.js` — Stiker Maker berbasis `sharp` (resize 512x512 +
  convert WebP), termasuk mode watermark Impact-style via composite SVG.
  Memakai `sharp` (sudah jadi dependensi Baileys) **bukan** `canvas` yang
  butuh native build dan sering gagal di Discloud.
- `src/commands/extras.js` — 11 command baru (total 82 command):
  - Stiker: `sticker` / `s` / `stiker` (+ alias `stikerwm`)
  - Reminder: `reminder` / `remind` / `ingatkan` (durasi 30 detik - 6 jam)
  - Bridge health: `bridge` / `pingbridge` / `statusbridge`
  - Ronda: `ronda` / `alarm` (mention kolektif, grup only)
  - Simi-simi: `simi` (13 kategori keyword, 7 fallback)
  - Pasangan: `pasangan` / `jodoh` (weton Jawa + zodiak + 4 skor)
- `src/lib/couple.js` — kalkulator weton/zodiak dengan **SHA256**
  (`crypto` bawaan Node), simetris (A&B = B&A) dan stabil lintas restart.
- `src/data/simiResponses.js` — database respons simi-simi.
- `scripts/test-extras.js` — 86 test (`npm run test:extras`).
- Blok `*CREATOR TOOLS*` di menu `.menu`.

**Fixed**
- `.ronda` memakai `sock.groupMetadata()` dan mengirim array `mentions`
  supaya tag benar-benar jalan di WhatsApp, bukan teks `@nomor` biasa.
- Teks watermark di-escape sebagai XML supaya karakter `<`, `&`, `"`
  tidak merusak SVG.
- Baris teks panjang di-wrap (maks 5 baris) supaya tidak menutupi gambar.

**Security**
- Batas ukuran file stiker 8 MB dan rasio gambar 0.25-4:1 agar tidak
  mengirim RAM di host dengan RAM kecil.
- Output `.ronda` dipotong pada 3500 karakter agar tidak kena limit WA.

**Notes**
- Stiker **video** sengaja tidak didukung: butuh binary `ffmpeg` (~70 MB)
  yang tidak tersedia di semua host. Bot menjawab pesan jelas, bukan crash.
- Reminder memakai `state.setGameTimer` (bukan `setTimeout` langsung)
  supaya timer di-`unref()` dan tidak menahan proses tetap hidup.
  Konsekuensi: reminder hilang saat bot restart — sifatnya sementara.

---

## [v1.2.0] — 2026-10-02 · Pyngrok Fallback & Bridge Hardening

### 🤖 GMARBINI (Discord Bot)

**Added**
- Modul `tunnel_ngrok.py` — provider tunnel ngrok (pyngrok). Karena pyngrok
  adalah library *in-process* (bukan subprocess), kelas `NgrokProcess` dibuat
  untuk **meniru antarmuka `subprocess.Popen`** (`poll`/`wait`/`terminate`/
  `kill`/`stdout`) sehingga `restart_tunnel()`, watchdog, dan health monitor
  tetap bekerja tanpa perubahan.
- `tunnel_ngrok_test.py` — 49 unit test (mock pyngrok, tanpa internet).
- Integrasi `pyngrok` di `keep_alive.py` sebagai fallback otomatis urutan ke-2
  setelah `cloudflared` (penting untuk container cloud yang tidak punya binary
  `cloudflared` dan tidak bisa menjalankan `npx`).
- `TUNNEL.md` — panduan lengkap semua provider tunnel.
- Deteksi mode cloud di `sync_wa_env()`: bila folder bot WA tidak ada di
  server, auto-sync dilewati dan hanya mencetak URL untuk disalin manual.
- Variabel `NGROK_AUTHTOKEN` di `.env.example`.
- Dependensi `pyngrok` di `requirements.txt`.

**Fixed**
- Dukungan TLD ngrok free-tier modern `*.ngrok-free.dev` pada
  `_normalize_url()`. Domain lama `*.ngrok.io` saja **tidak** cukup — ini
  ditemukan hanya lewat tunnel sungguhan, unit test tetap lulus karena
  memakai domain tebakan.
- `_spawn_ngrok()` kini mendeteksi URL instan (tidak lewat stdout), sehingga
  tidak memunculkan reader/watchdog yang tidak relevan.
- `_host_matches()` menolak `evil-serveo.com` / `evil-ngrok.io`
  (wajib `endswith("." + suffix)`, bukan `endswith(suffix)`).

**Security**
- Sanitasi URL ngrok menolak: skema non-https, domain polos `ngrok.io`,
  domain penipu yang hanya *mengandung* label, dan `javascript:`.
- `BRIDGE_SECRET_KEY` diganti dari string berpola mudah ditebak
  (`SirNaloleZenithBridgeKey2026SecureToken!`) menjadi **64 karakter acak**
  (`secrets.token_urlsafe(48)`) di kedua `.env`, plus audit
  `secret_strength()` yang tampil di `/health`.
- Verifikasi ulang kebijakan Read-Only: `audit_readonly.py` (parse AST
  `zenith_features.py`) melaporkan **10 command read-only, 0 bocor**.
- `assert_read_only_policy()` dipanggil saat import — bot **crash saat
  start** bila ada command tulis yang bocor ke whitelist.

### 📱 GMAROKEZ (WhatsApp Bot)

**Added**
- `scripts/test-live-bridge.js` — uji end-to-end lewat tunnel publik sungguhan
  (script npm: `npm run test:bridge:live`).
- Opsi `rawResponse` di `src/lib/api.js` (backward-compatible) agar client
  bisa membedakan HTTP 401/403/429/503 dari kegagalan jaringan.

**Fixed**
- Header `ngrok-skip-browser-warning: true` dikirim pada
  `src/lib/discordBridge.js`. Tanpa header ini, ngrok Free Tier membalas
  **halaman peringatan HTML `ERR_NGROK_6024`** (bukan JSON) sehingga seluruh
  `.dc-*` selalu gagal meski tunnel aktif. Header ini diabaikan oleh
  Cloudflare/localtunnel, jadi aman untuk semua provider.

---

## [v1.1.0] — 2026-10-02 · Bridge API & Multi-Cloud Deployment

### 🤖 GMARBINI (Discord Bot)

**Added**
- REST API bridge di `bridge_api.py` — `POST /api/v1/bridge/execute`
  dan `GET /health`, dilindungi header `x-bridge-token`.
- `keep_alive.py` — Flask (port 8080, thread terpisah) + health monitor
  + watchdog + auto-reconnect + auto-sync `.env`.
- `bridge_server.py` — entry point untuk hosting permanen (bot Discord +
  Flask dalam satu proses, plus self-health-check anti-sleep).
- `bridge_env.py` — pemuat `.env` tanpa dependency baru.
- `bridge_format.py` — konverter Embed/Markdown Discord → WhatsApp.
- File config multi-cloud: `railway.json`, `render.yaml`, `Dockerfile`,
  `Procfile`, `.dockerignore`.
- `DEPLOYMENT.md` — panduan mode lokal vs hosting permanen.
- `.gitignore` baru (bot Discord sebelumnya tidak punya).

**Fixed**
- Token Discord dipindahkan dari plaintext `main.py` ke
  `os.environ["DISCORD_TOKEN"]`.
- Tidak memakai FastAPI/Uvicorn — `RAM=100` MB + `discord.py` prone OOM;
  `Flask` yang sudah ada di `requirements.txt` dipakai.

**Changed**
- Provider tunnel `serveo` dipindah ke urutan **terakhir**: sejak 2025
  Serveo menolak klien anonim (`BadAuthenticationType`), dan URL-nya
  membalas `502 Bad Gateway`.

### 📱 GMAROKEZ (WhatsApp Bot)

**Added**
- `src/lib/discordBridge.js` — HTTP client ke Bridge API memakai
  `requestJson` bawaan (native fetch, **tanpa axios**).
- `src/commands/discordBridge.js` — 10 command `.dc-*` + alias `dcz`/`dcg`.
- Integrasi blok menu *Zenith Gateway* di `src/commands/gmarokez.js`.
- Variabel `DISCORD_BRIDGE_URL` di `.env` / `.env.example`.

**Fixed**
- **Bug prefix di chat pribadi**: `handler.js` hanya melepas prefix untuk
  grup, sehingga `.dc-profile` di PM tidak pernah cocok dengan key
  `dc-profile`. Sekarang berlaku untuk grup **dan** PM.

---

## [v1.0.0] — Genesis Release

### 🤖 GMARBINI (Discord Bot)
- Bot Discord ZGSX dengan 77 command: Monster Hunter RPG (hunt/party/contract/
  deviant), ekonomi (shop/bank/deposit/market), gear & crafting, quest board,
  pet & simulasi (cafe/fishfarm/garage/gym), achievement 900+ across 12
  sistem, minigame, dan modul admin (core deployer/sysadmin).
- Penyimpanan state di SQLite (`zenith_state.sqlite3`) via
  `zenith_storage.py` (WAL mode + `asyncio.Lock`).

### 📱 GMAROKEZ (WhatsApp Bot)
- Bot WhatsApp Baileys: 20 minigame kompetitif + God Eater — Fenrir Division
  (hunt/lobby/party/loadout/crafting), command vibe (roast AI, khodam,
  red flag, brat), owner menu (stats/broadcast/ban/whois), anti-spam,
  dan session self-heal.

---

## 📌 Ringkasan Test Saat Ini

| Suite | Lokasi | Jumlah |
|---|---|---|
| `bridge_test.py` | GMARBINI | 132 |
| `tunnel_ngrok_test.py` | GMARBINI | 49 |
| `tunnel_test.py` | GMARBINI | 42 |
| `smoke_test.py` | GMARBINI | 29 |
| `test-bridge.js` | GMAROKEZ | 65 |
| `test-owner.js` | GMAROKEZ | 67 |
| `test:bridge:live` | GMAROKEZ | 4 (butuh tunnel aktif) |

**Total 388 test.** Jalankan:

```powershell
cd "GMARBINI Discord-bot"
python audit_readonly.py; python bridge_test.py
python smoke_test.py; python tunnel_test.py; python tunnel_ngrok_test.py

cd "..\GMAROKEZ Whatsapp-bot"
npm run test:bridge; npm run test; npm run check:len
node scripts/test-owner.js; npm run test:bridge:live
```

---

## 📝 Panduan Menulis Entri Baru

1. **Tentukan versi** mengikuti SemVer: naik **minor** bila ada fitur baru,
   naik *patch* bila hanya perbaikan.
2. **Tambah blok versi di paling atas**, tepat di bawah judul dan tabel
   arsitektur — versi terbaru selalu di atas (descending).
3. **Pisahkan per bot** dengan heading `### 🤖 GMARBINI (Discord Bot)` dan
   `### 📱 GMAROKEZ (WhatsApp Bot)`. Kalau hanya satu bot yang berubah,
   tetap sertakan **keduanya** — tulis "—" pada yang tidak berubah agar
   jelas tidak ada perubahan, bukan lupa dicatat.
4. **Gunakan label standar**:
   - `**Added:**` fitur/berkas baru
   - `**Changed:**` perilaku diubah, backward-compatible
   - `**Fixed:**` bug diperbaiki
   - `**Security:**` perubahan terkait keamanan/secret
   - `**Removed:**` fitur/command dihapus
5. **Rujuk file konkret** (`src/handler.js`, `bridge_api.py`) supaya mudah
   ditelusuri.
6. **Catat keputusan arsitektur** di bagian `Notes` bila ada alasan penting
   (mis. kenapa `serveo` diturunkan urutannya).
7. **Perbarui tabel test** bila menambah/menghapus test suite.
8. Kalau unsure apakah perubahan ini breaking, default ke `**Fixed:**`
   agar versi tidak naik major.

### Contoh entri

```markdown
## [v1.3.0] — 2026-10-10 · <Judul Singkat>

### 🤖 GMARBINI (Discord Bot)

**Added**
- Fungsi `foo()` di `bridge_api.py` untuk ...

**Fixed**
- Bug di `bar.py` yang menyebabkan ...

**Notes**
- Guardian `assert_read_only_policy()` diperluas untuk ...

### 📱 GMAROKEZ (WhatsApp Bot)

**Changed**
- `src/commands/bridge.js` sekarang memakai ...

### 📝 Test
- `bridge_test.py`: 132 → 138 test
```
