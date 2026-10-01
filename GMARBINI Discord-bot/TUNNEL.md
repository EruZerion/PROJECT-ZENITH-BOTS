# 🚇 TUNNEL — Guide Lengkap

Bridge API (Flask port 8080) harus bisa dijangkau dari internet supaya bot
WhatsApp bisa memanggilnya. Ada 4 provider, dipilih lewat `BRIDGE_TUNNEL`.

## Urutan Prioritas (`auto`)

| # | Provider | Perlu | Cocok untuk |
|---|----------|-------|-------------|
| 1 | **cloudflared** | binary (winget) | PC lokal, paling stabil |
| 2 | **ngrok** | authtoken | **Container cloud (Discloud/Render)** |
| 3 | localtunnel | Node.js + npx | cadangan PC |
| 4 | serveo | OpenSSH | **Sudah mati** (tolak klien anonim) |

## Konfigurasi

```env
BRIDGE_TUNNEL=auto            # auto | cloudflared | ngrok | localtunnel | serveo | none
NGROK_AUTHTOKEN=xxxx         # https://dashboard.ngrok.com/get-started/your-authtoken
BRIDGE_SYNC_WA_ENV=true       # lokal: auto-update .env WA
```

## Cloudflared (PC lokal)

```powershell
winget install --id Cloudflare.cloudflared
```

Domain: `*.trycloudflare.com` — **tidak perlu token**.

## Ngrok (cloud / container)

```powershell
pip install pyngrok
```

Domain free tier modern: **`*.ngrok-free.dev`** (bukan `.ngrok.io`).
Keduanya didukung — lihat `tunnel_ngrok.py`.

### ⚠️ WAJIB: header skip browser warning

Ngrok free tier mengembalikan halaman peringatan `ERR_NGROK_6024`
(bukan JSON) kalau request tidak membawa header:

```
ngrok-skip-browser-warning: true
```

Bot WA **sudah mengirim header ini** di `src/lib/discordBridge.js`.
Kalau test live gagal dengan `ERR_NGROK_6024`, periksa header tersebut.

## Mode Cloud (Discloud / Render)

Di container, folder bot WhatsApp **tidak ada**, jadi auto-sync mustahil.
`keep_alive.sync_wa_env()` mendeteksi ini (`os.path.isdir` → False) dan
hanya mencetak:

```
[BRIDGE SYNC] Mode cloud: folder WA tidak ditemukan (...)
     Salin manual DISCORD_BRIDGE_URL=https://xxx.ngrok-free.dev ke .env bot WA.
```

Disinya `BRIDGE_SYNC_WA_ENV=false` supaya tidakDiam-diam gagal.

## Perbedaan Arsitektur: ngrok vs Subprocess

Provider lain (cloudflared/serveo/localtunnel) dijalankan sebagai
`subprocess`; URL dibaca dari stdout. **pyngrok berbeda** — ia library
in-process yang mengembalikan URL langsung.

Supaya `restart_tunnel()`, watchdog, dan health monitor tidak berubah,
`NgrokProcess` (di `tunnel_ngrok.py`) meniru antarmuka `subprocess.Popen`:

| Metode subprocess | NgrokProcess |
|---|---|
| `poll()` | selalu `None` (hidup) / `0` (mati) |
| `stdout` | `None` → `_reader()` langsung skip |
| `terminate()` / `kill()` | `ngrok.disconnect()` + `ngrok.kill()` |
| `public_url` | **atribut tambahan** — dibaca `restart_tunnel()` |

`restart_tunnel()` cek `getattr(proc, "public_url", None)`: kalau ada, langsung
pakai tanpa thread reader/watchdog. Provider subprocess tidak punya atribut
ini, jadi alur lamanya tetap utuh.

## Non-Blocking

- `start_tunnel()` jalan di **daemon thread** (`run()`).
- Semua di-wrap `try/except` — token kosong, kuota habis, atau pyngrok belum
  terpasang **tidak** menghentikan bot Discord maupun Flask.
- Kegagalan ngrok otomatis lanjut ke provider berikutnya
  (`restart_tunnel()` melakukan `continue`).

## Keamanan

`_normalize_url()` memvalidasi:

- Protokol harus `https://` (http dipaksa naik).
- Host harus **subdomain resmi** ngrok dengan `endswith("." + suffix)`:
  - `abc.ngrok-free.dev` ✅
  - `evil-ngrok.io` ❌ (hanya berisi label, bukan subdomain)
  - `abc.ngrok.io.evil.com` ❌
  - `ngrok.io` polos ❌ (situs utama, bukan tunnel)

## Test

```bash
python tunnel_ngrok_test.py    # 49 test, tanpa internet (mock pyngrok)
python tunnel_test.py          # 42 test, tunnel & sync .env

# test NYATA lewat tunnel publik (butuh bot Discord jalan)
npm run test:bridge:live       # dari folder GMAROKEZ
```

`test-live-bridge.js` memanggil API sungguhan, mencetak preview balasan,
dan memverifikasi command terlarang (`hunt`) ditolak dengan `read_only`.