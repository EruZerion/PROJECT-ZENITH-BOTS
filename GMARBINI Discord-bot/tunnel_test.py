"""Test untuk auto-reconnect tunnel + auto-sync URL ke .env WhatsApp.

Jalankan: python tunnel_test.py
Tidak butuh internet & tidak menjalankan tunnel sungguhan.
"""

import os
import sys
import tempfile
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

PASS = FAIL = 0


def ok(label, condition, extra=""):
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f"  OK   {label}")
    else:
        FAIL += 1
        print(f"  X    {label}  {extra}")


# -------------------------------------------------------------
print("\n=== 1. IMPORT & KONFIGURASI ===")
import keep_alive  # noqa: E402

ok("modul termuat", hasattr(keep_alive, "start_tunnel"))
ok("PORT dari env", keep_alive.PORT == 8080, str(keep_alive.PORT))
ok("HEALTH_INTERVAL = 60 detik", keep_alive.HEALTH_INTERVAL == 60)
ok("HEALTH_FAIL_THRESHOLD = 3", keep_alive.HEALTH_FAIL_THRESHOLD == 3)
ok("RETRY_DELAY = 5 detik", keep_alive.RETRY_DELAY == 5)
ok("sync WA env sesuai .env saat ini (user sudah menyalakan)",
   isinstance(keep_alive.SYNC_WA_ENV, bool))
ok("URL WA env diarahkan ke folder GMAROKEZ",
   keep_alive.WA_ENV_PATH.replace("/", os.sep).endswith(
       "GMAROKEZ Whatsapp-bot" + os.sep + ".env"))

# -------------------------------------------------------------
print("\n=== 2. PENYARINGAN URL (anti-spoof) ===")
# Simulasikan baris output tunnel dengan beberapa jenis URL.
cases = [
    ("Forwarding HTTP traffic from https://abc-xyz.trycloudflare.com",
     "trycloudflare.com", True),
    # Provider lain -> harus diabaikan (tidak salah tangkap).
    ("Forwarding HTTP traffic from https://abc.trycloudflare.com",
     "loca.lt", False),
    ("https://loca.lt/mytunnel", "loca.lt", True),
    # ANTI-SPOOF: domain yang cuma "mengandung" label provider harus ditolak.
    ("hello https://evil-serveo.com/phish", "serveo", False),
    ("https://serveo.evil.com/x", "serveo", False),
    ("https://attacker.com/serveo", "serveo", False),
    ("https://xyz.serveo.net", "serveo.net", True),
    ("tidak ada url di baris ini", "serveo", False),
    ("https://abc.serveousercontent.com", "serveo", False),
]

for line, suffix, should_accept in cases:
    import re
    match = keep_alive._URL_RE.search(line)
    if not match:
        got = False
    else:
        url = match.group(0).rstrip(".,")
        host = url.split("://", 1)[1].split("/", 1)[0]
        got = keep_alive._host_matches(host, suffix)
    ok(f"suffix '{suffix}' accept={should_accept}",
       got == should_accept, f"URL={match.group(0) if match else None}")

# -------------------------------------------------------------
print("\n=== 3. SYNC KE .env (atomic, tidak menimpa secret) ===")
tmpdir = tempfile.mkdtemp()
wa_env = os.path.join(tmpdir, ".env")
keep_alive.SYNC_WA_ENV = True
keep_alive.WA_ENV_PATH = wa_env

# Seed file existing: WA bot sungguhan punya banyak key.
with open(wa_env, "w", encoding="utf-8") as f:
    f.write(
        "PREFIX=.\n"
        "OWNER_NUMBER=628123456789\n"
        "BOT_OWNER_NAME=Sir-Nalole\n"
        "DISCORD_BRIDGE_URL=https://url-lama.trycloudflare.com\n"
        "BRIDGE_SECRET_KEY=RahasiaYangTidakBolehBerubah\n"
        "BRIDGE_ENABLED=true\n"
    )

url_baru = "https://baru-123-456.serveousercontent.com"
hasil = keep_alive.sync_wa_env(url_baru)
ok("sync berhasil", hasil is True)

with open(wa_env, "r", encoding="utf-8") as f:
    isi = f.read()

ok("URL lama diganti", url_baru in isi)
ok("URL lama tidak ada lagi", "url-lama.trycloudflare" not in isi)
ok("BRIDGE_SECRET_KEY tidak berubah",
   "BRIDGE_SECRET_KEY=RahasiaYangTidakBolehBerubah" in isi)
ok("PREFIX tidak berubah", "PREFIX=." in isi)
ok("OWNER_NUMBER tidak berubah", "OWNER_NUMBER=628123456789" in isi)
ok("BOT_OWNER_NAME tidak berubah", "BOT_OWNER_NAME=Sir-Nalole" in isi)
ok("BRIDGE_ENABLED tidak berubah", "BRIDGE_ENABLED=true" in isi)
ok("hanya 1 baris DISCORD_BRIDGE_URL",
   sum(1 for l in isi.splitlines() if l.startswith("DISCORD_BRIDGE_URL=")) == 1)
ok("tidak ada file .tmp yang tertinggal",
   not os.path.exists(wa_env + ".tmp"))

# -------------------------------------------------------------
print("\n=== 4. SYNC KE FILE YANG BELUM ADA ===")
wa_env2 = os.path.join(tmpdir, "sub", ".env")
keep_alive.WA_ENV_PATH = wa_env2
hasil2 = keep_alive.sync_wa_env("https://baru-2.serveo.net")
ok("file baru dibuat", hasil2 is True and os.path.exists(wa_env2))
with open(wa_env2, "r", encoding="utf-8") as f:
    isi2 = f.read()
ok("isi file baru benar", "DISCORD_BRIDGE_URL=https://baru-2.serveo.net" in isi2)

# -------------------------------------------------------------
print("\n=== 5. SYNC MATI = TIDAK MENULIS ===")
keep_alive.SYNC_WA_ENV = False
wa_env3 = os.path.join(tmpdir, "jangan-tulis.env")
keep_alive.WA_ENV_PATH = wa_env3
hasil3 = keep_alive.sync_wa_env("https://tidak-harus-tulis.serveo.net")
ok("sync mati -> return False", hasil3 is False)
ok("file tidak dibuat", not os.path.exists(wa_env3))

# -------------------------------------------------------------
print("\n=== 6. STATE & MONITOR ===")
keep_alive._current.update({"url": "https://test.serveo.net",
                            "provider": "serveo", "proc": None, "fails": 0})
ok("state menyimpan URL", keep_alive._current["url"] == "https://test.serveo.net")

# Probe ke URL yang pasti tidak ada -> harus False, tidak crash.
ok("_probe ke URL mati -> False", keep_alive._probe("https://127.0.0.1:1") is False)
ok("_probe ke URL tidak valid -> False",
   keep_alive._probe("bukan-url") is False)

# -------------------------------------------------------------
print("\n=== 7. RECONNECT & FALLBACK ===")
original_spawn = keep_alive._providers
call_log = []


def fake_spawn_cloudflared():
    call_log.append("cloudflared")
    raise FileNotFoundError("tidak ada")


def fake_spawn_localtunnel():
    call_log.append("localtunnel")
    raise FileNotFoundError("tidak ada")


def fake_spawn_serveo():
    call_log.append("serveo")
    return type("P", (), {"stdout": None})(), "serveo"


keep_alive._providers = lambda: [
    fake_spawn_cloudflared, fake_spawn_localtunnel, fake_spawn_serveo
]
keep_alive.TUNNEL_MODE = "auto"

hasil4 = keep_alive.restart_tunnel()
ok("restart_tunnel sukses", hasil4 is True)
ok("provider dicoba berurutan", call_log == ["cloudflared", "localtunnel", "serveo"],
   str(call_log))
ok("state provider terupdate", keep_alive._current["provider"] == "serveo")
ok("state URL direset", keep_alive._current["url"] is None)
ok("state fails direset", keep_alive._current["fails"] == 0)

# Semua provider gagal -> return False, tidak crash.
keep_alive._providers = lambda: [fake_spawn_cloudflared]
hasil5 = keep_alive.restart_tunnel()
ok("semua provider gagal -> False", hasil5 is False)

# -------------------------------------------------------------
print("\n=== 8. MONITOR LOOP (3x gagal -> restart) ===")
probe_calls = []
restart_calls = []


def fake_probe(url):
    probe_calls.append(url)
    return False     # selalu gagal -> harus memicu restart


def fake_restart():
    restart_calls.append(time.time())
    return True


keep_alive._probe = fake_probe
keep_alive.restart_tunnel = fake_restart
keep_alive.HEALTH_INTERVAL = 0.1     # percepat untuk test
keep_alive.HEALTH_FAIL_THRESHOLD = 3

with keep_alive._STATE_LOCK:
    keep_alive._current.update({"url": "https://test.serveo.net",
                                "provider": "serveo", "proc": None, "fails": 0})

t = threading.Thread(target=keep_alive._monitor_tunnel_health, daemon=True)
t.start()
time.sleep(0.8)
ok("probe dipanggil", len(probe_calls) > 0, str(len(probe_calls)))
ok("restart dipanggil setelah 3x gagal", len(restart_calls) >= 1,
   f"probe={len(probe_calls)} restart={len(restart_calls)}")

# pastikan monitor tidak sultan saat tunnel sehat
probe_calls.clear()
restart_calls.clear()
keep_alive._probe = lambda url: True
with keep_alive._STATE_LOCK:
    keep_alive._current["fails"] = 0
time.sleep(0.5)
ok("tunnel sehat -> tidak ada restart", len(restart_calls) == 0)

keep_alive._probe = keep_alive.__dict__.get("_probe", fake_probe)
keep_alive._providers = original_spawn

# -------------------------------------------------------------
print("\n" + "=" * 58)
print(f"  HASIL: {PASS} lulus, {FAIL} gagal")
print("=" * 58)
sys.exit(0 if FAIL == 0 else 1)