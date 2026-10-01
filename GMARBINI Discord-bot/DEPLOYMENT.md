# 🌐 DEPLOYMENT — GMARBINI Bridge

Bot Discord punya **dua komponen** yang harus hidup bersamaan:
1. **Bot Discord** (discord.py) — connect ke Gateway.
2. **Bridge API** (Flask port 8080) — dibaca bot WhatsApp.

Ada 2 mode operasi. Pilih salah satu.

---

## 🅰️ MODE LOKAL (Testing / Dev)

Pakai tunnel gratis. Cocok buat nyoba fitur `.dc-profile` dari WhatsApp.

### Setup (sekali saja)

```powershell
winget install --id Cloudflare.cloudflared
```

### Jalanin

```powershell
# Terminal 1 — bot Discord + tunnel
cd "D:\FILE FILE FOLDER\PROJECT ZENITH BOTS\GMARBINI Discord-bot"
python main.py

# Terminal 2 — bot WhatsApp
cd "D:\FILE FILE FOLDER\PROJECT ZENITH BOTS\GMAROKEZ Whatsapp-bot"
node index.js
```

Selesai. `.env` WhatsApp **otomatis terisi** oleh `BRIDGE_SYNC_WA_ENV=true`.

### ⚠️ Batasan mode lokal

| Masalah | Dampak |
|---|---|
| PC harus nyala terus | Bot mati kalau PC mati |
| URL tunnel berubah tiap restart | Auto-sync menutupi ini, tapi butuh 3-5 detik |
| Tidak cocok untuk production | — |

---

## 🅱️ MODE PERMANEN 24/7 (Recommended)

Deploy Flask ke platform gratis → dapat URL HTTPS yang **tidak pernah berubah**.

### Kenapa perlu hosting?

Tunnel gratis selalu berubah URL saat restart. Kalau bot WA memakai URL lama,
semua `.dc-*` gagal. Hosting permanen solving ini.

### railway.json

```bash
npm install -g @railway/cli
railway login
cd "GMARBINI Discord-bot"
railway init
railway up
```

Lalu di Railway Dashboard → **Variables**:

| Key | Value |
|---|---|
| `DISCORD_TOKEN` | token dari Discord Developer Portal |
| `BRIDGE_SECRET_KEY` | **SAMA** dengan yang di `.env` bot WA |
| `BRIDGE_TUNNEL` | `none` |
| `PORT` | ( Railway isi otomatis) |

Copy URL dari Railway (`https://xxx.up.railway.app`) → paste ke
`DISCORD_BRIDGE_URL` di `.env` bot WhatsApp.

### render.yaml

Push repo ke GitHub, lalu di Render:
**New → Blueprint** → pilih repo → Apply.

Render generate `BRIDGE_SECRET_KEY` 64-char otomatis. Tinggal isi
`DISCORD_TOKEN` dan **salin secret-nya** ke `.env` bot WA.

### Dockerfile (Koyeb / VPS)

```bash
docker build -t gmarbini-bridge .
docker run -d -p 8080:8080 \
  -e DISCORD_TOKEN="..." \
  -e BRIDGE_SECRET_KEY="..." \
  -e BRIDGE_TUNNEL=none \
  gmarbini-bridge
```

---

## 🔐 WAJIB: `.env` Tidak Boleh masuk Repo

`.gitignore` dan `.dockerignore` sudah menyertakan `.env`.
Double check sebelum push:

```bash
git status              # pastikan .env tidak staged
git check-ignore -v .env
```

Kalau `.env` pernah ter-commit sebelumnya, rotate `BRIDGE_SECRET_KEY`
dan `DISCORD_TOKEN`.

---

## 🧪 Verifikasi

```powershell
# Health check
curl https://<URL-BRIDGE>/health

# Test command
curl -X POST https://<URL-BRIDGE>/api/v1/bridge/execute `
  -H "x-bridge-token: <BRIDGE_SECRET_KEY>" `
  -H "Content-Type: application/json" `
  -d '{"command":"profile","sender":"6281234567890"}'
```

Harus balas `{"status":"success", "response":[...]}` dengan data Discord asli.

Dari WhatsApp: ketik `.dc-help` → cek status koneksi, lalu `.dc-profile`.

---

## 🧪 Test Suite

```powershell
cd "GMARBINI Discord-bot"
python bridge_test.py    # 127 test — logika bridge & format
python smoke_test.py     # 29 test — end-to-end dgn loop bot
python tunnel_test.py    # 42 test — tunnel & sync .env
```

---

## 🗂️ File Konfigurasi

| File | Untuk |
|---|---|
| `main.py` | Discloud / lokal (bot Discord dobel) |
| `bridge_server.py` | Hosting permanen (bot + Flask satu proses) |
| `railway.json` | Railway |
| `render.yaml` | Render Blueprint |
| `Dockerfile` | Koyeb / VPS / container |
| `Procfile` | PlatformHeroku-style |
| `.dockerignore` | Cegah secret masuk image |