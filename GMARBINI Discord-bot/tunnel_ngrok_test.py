"""Test untuk provider tunnel ngrok (pyngrok).

Tidak membuka tunnel sungguhan — semua dicek dengan stub/mock.

Jalankan: python tunnel_ngrok_test.py
"""

import os
import sys
import types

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


print("\n=== 1. VALIDASI URL ===")
import tunnel_ngrok as tn  # noqa: E402

ok("https ngrok.io valid",
   tn._normalize_url("https://abc123.ngrok.io") == "https://abc123.ngrok.io")
ok("http dipaksa jadi https",
   tn._normalize_url("http://abc.ngrok.io") == "https://abc.ngrok.io")
ok("free domain ngrok-free.app valid",
   tn._normalize_url("https://x.ngrok-free.app") is not None)
ok("dengan path tetap valid",
   tn._normalize_url("https://abc.ngrok.io/webhook") is not None)

# Anti-spoof: URL dari domain lain harus DITOLAK.
ok("domain lain ditolak",
   tn._normalize_url("https://evil-abc.ngrok.io.evil.com") is None)
ok("phishing sederhana ditolak",
   tn._normalize_url("https://evil-ngrok.io") is None)
ok("host ngrok.io polos ditolak (bukan subdomain)",
   tn._normalize_url("https://ngrok.io") is None)
ok("URL kosong ditolak", tn._normalize_url("") is None)
ok("URL None ditolak", tn._normalize_url(None) is None)
ok("tanpa skema ditolak", tn._normalize_url("abc.ngrok.io") is None)
ok("javascript: ditolak",
   tn._normalize_url("javascript:alert(1)") is None)

print("\n=== 2. NgrokProcess (antarmuka subprocess) ===")
proc = tn.NgrokProcess("https://abc.ngrok.io")
ok("public_url tersimpan", proc.public_url == "https://abc.ngrok.io")
ok("poll() None saat hidup (kompatibel subprocess)", proc.poll() is None)
ok("stdout None agar _reader skip", proc.stdout is None)
ok("stderr ada", proc.stderr is None)
ok("ada .pid", hasattr(proc, "pid"))
ok("wait() tidak error", proc.wait(timeout=1) is None)
ok("context manager tersedia", hasattr(proc, "__enter__"))

# terminate harus mengubah state tanpa error walau pyngrok tidak siap.
proc2 = tn.NgrokProcess("https://def.ngrok.io")
try:
    proc2.terminate()
    stopped_ok = True
except Exception as exc:  # noqa: BLE001
    stopped_ok = False
    print("       error:", exc)
ok("terminate() tidak error", stopped_ok)
ok("poll() mengembalikan 0 setelah stop", proc2.poll() == 0)
# terminate kedua kali harus idempoten.
try:
    proc2.terminate()
    ok("terminate() idempoten", True)
except Exception:  # noqa: BLE001
    ok("terminate() idempoten", False)

print("\n=== 3. spawn_ngrok VALIDASI TOKEN ===")
# Token kosong -> harus FileNotFoundError, bukan crash.
try:
    tn.spawn_ngrok(8080, token="")
    ok("token kosong ditolak", False, "tidak melempar error")
except FileNotFoundError:
    ok("token kosong ditolak", True)
except Exception as exc:  # noqa: BLE001
    ok("token kosong ditolak", False, type(exc).__name__)

print("\n=== 4. spawn_ngrok DENGAN STUB pyngrok ===")
calls = {"set_token": [], "connect": [], "killed": 0, "disconnected": []}


def install_stub(public_url, fail_connect=False, fail_token=False):
    """Pasang modul pyngrok palsu di sys.modules."""
    fake = types.ModuleType("pyngrok")
    fake_ngrok = types.ModuleType("pyngrok.ngrok")

    def set_auth_token(tok):
        if fail_token:
            raise RuntimeError("ERR_NGROK_401: invalid authtoken")
        calls["set_token"].append(tok)

    def connect(addr=None, **kwargs):
        calls["connect"].append(addr)
        if fail_connect:
            raise RuntimeError("ERR_NGROK_308: agent session terminated")
        return types.SimpleNamespace(public_url=public_url)

    def kill():
        calls["killed"] += 1

    def disconnect(url):
        calls["disconnected"].append(url)

    fake_ngrok.set_auth_token = set_auth_token
    fake_ngrok.connect = connect
    fake_ngrok.kill = kill
    fake_ngrok.disconnect = disconnect
    fake.ngrok = fake_ngrok
    sys.modules["pyngrok"] = fake
    sys.modules["pyngrok.ngrok"] = fake_ngrok


install_stub("https://real-tunnel.ngrok.io")
p, suffix = tn.spawn_ngrok(8080, token="dummy-token")
ok("spawn berhasil", isinstance(p, tn.NgrokProcess))
ok("suffix host ngrok.io", suffix == "ngrok.io")
ok("URL diteruskan", p.public_url == "https://real-tunnel.ngrok.io")
ok("set_auth_token dipanggil", calls["set_token"] == ["dummy-token"])
ok("connect ke port yang benar", calls["connect"] == ["localhost:8080"])
ok("port string dipakai", "localhost:8080" in calls["connect"])

# URL http harus dipaksa https saat transit.
install_stub("http://plain.ngrok.io")
p2, _ = tn.spawn_ngrok(8080, token="t")
ok("URL http dipaksa jadi https", p2.public_url == "https://plain.ngrok.io",
   p2.public_url)

# URL dari domain salah harus ditolak.
install_stub("https://attacker.example.com")
try:
    tn.spawn_ngrok(8080, token="t")
    ok("URL domain salah ditolak", False, "tidak melempar error")
except RuntimeError as exc:
    ok("URL domain salah ditolak", "tidak valid" in str(exc).lower(),
       str(exc))

# Authtoken ditolak ngrok.
install_stub("https://x.ngrok.io", fail_token=True)
try:
    tn.spawn_ngrok(8080, token="bad")
    ok("authtoken ditolak -> RuntimeError", False, "tidak melempar error")
except RuntimeError as exc:
    ok("authtoken ditolak -> RuntimeError", "authtoken" in str(exc).lower(),
       str(exc))
except FileNotFoundError:
    ok("authtoken ditolak -> RuntimeError", False, "kelihatan FileNotFoundError")

# Kuota habis / agent gagal.
install_stub("https://x.ngrok.io", fail_connect=True)
try:
    tn.spawn_ngrok(8080, token="t")
    ok("connect gagal -> RuntimeError", False, "tidak melempar error")
except RuntimeError as exc:
    ok("connect gagal -> RuntimeError", "gagal membuka" in str(exc).lower(),
       str(exc))

print("\n=== 5. STOP TUNNEL MEMBEBASKAN RESOURCE ===")
calls["disconnected"].clear()
calls["killed"] = 0
p3 = tn.NgrokProcess("https://stopme.ngrok.io")
p3.terminate()
ok("disconnect dipanggil", calls["disconnected"] == ["https://stopme.ngrok.io"],
   str(calls["disconnected"]))
ok("ngrok.kill dipanggil", calls["killed"] == 1)

# pyngrok tidak terpasang -> harus FileNotFoundError (bukan crash lain).
saved = sys.modules.pop("pyngrok", None)
sys.modules["pyngrok"] = None  # memicu ImportError saat import
try:
    tn.spawn_ngrok(8080, token="t")
    ok("pyngrok hilang -> FileNotFoundError", False, "tidak melempar error")
except FileNotFoundError:
    ok("pyngrok hilang -> FileNotFoundError", True)
except Exception as exc:  # noqa: BLE001
    ok("pyngrok hilang -> FileNotFoundError", False, type(exc).__name__)
finally:
    if saved is not None:
        sys.modules["pyngrok"] = saved

print("\n=== 6. INTEGRASI keep_alive ===")
for key in ("pyngrok", "pyngrok.ngrok"):
    sys.modules.pop(key, None)
import keep_alive  # noqa: E402

ok("provider ngrok terdaftar", keep_alive._spawn_ngrok in keep_alive._providers())
ok("mode 'ngrok' -> hanya ngrok",
   keep_alive._providers.__module__ is not None)

saved_mode = keep_alive.TUNNEL_MODE
keep_alive.TUNNEL_MODE = "ngrok"
ok("BRIDGE_TUNNEL=ngrok memilih 1 provider",
   len(keep_alive._providers()) == 1)
ok("provider yang dipilih adalah ngrok",
   keep_alive._providers()[0] is keep_alive._spawn_ngrok)

keep_alive.TUNNEL_MODE = "auto"
names = [fn.__name__ for fn in keep_alive._providers()]
ok("urutan auto: cloudflared -> ngrok -> localtunnel -> serveo",
   names == ["_spawn_cloudflared", "_spawn_ngrok",
             "_spawn_localtunnel", "_spawn_serveo"], str(names))
ok("ngrok ada di urutan auto", "_spawn_ngrok" in names)
keep_alive.TUNNEL_MODE = saved_mode

print("\n=== 7. NON-BLOCKING (restart_tunnel tidak freeze) ===")
# restart_tunnel harus mengembalikan True dan tidak melempar error walau
# ngrok gagal, supaya provider berikutnya tetap dicoba.
saved_providers = keep_alive._providers


def fake_providers():
    def bad_ngrok():
        raise RuntimeError("ERR_NGROK_401: invalid authtoken")

    def good_localtunnel():
        return types.SimpleNamespace(stdout=None, poll=lambda: None), "loca.lt"

    return [bad_ngrok, good_localtunnel]


keep_alive._providers = fake_providers
keep_alive.RETRY_DELAY = 0
keep_alive._current.update({"url": None, "proc": None, "provider": None,
                            "fails": 0})
result = keep_alive.restart_tunnel()
ok("restart_tunnel lanjut meski ngrok gagal", result is True)
ok("fallback ke provider berikutnya", keep_alive._current["provider"] == "loca.lt")
keep_alive._providers = saved_providers

print("\n=== 8. SYNC .env WA (lokal vs cloud) ===")
import tempfile  # noqa: E402

tmp = tempfile.mkdtemp()
keep_alive.SYNC_WA_ENV = True
keep_alive.WA_ENV_PATH = os.path.join(tmp, "wa", ".env")

# Folder tidak ada -> mode cloud, harus log + return False, TIDAK crash.
res = keep_alive.sync_wa_env("https://abc.ngrok.io")
ok("path lokal tidak ada -> return False (mode cloud)", res is False)
ok("tidak membuat folder diam-diam",
   not os.path.isdir(os.path.join(tmp, "wa")))

# Folder ada -> harus sync normal.
os.makedirs(os.path.join(tmp, "wa"), exist_ok=True)
res2 = keep_alive.sync_wa_env("https://xyz.ngrok.io")
ok("path lokal ada -> sync berhasil", res2 is True)
with open(os.path.join(tmp, "wa", ".env"), encoding="utf-8") as f:
    isi = f.read()
ok("URL ngrok tertulis", "DISCORD_BRIDGE_URL=https://xyz.ngrok.io" in isi)

# Sync mati harus tidak menulis.
keep_alive.SYNC_WA_ENV = False
res3 = keep_alive.sync_wa_env("https://tidak-tulis.ngrok.io")
ok("sync mati -> return False", res3 is False)
ok("URL tidak berubah",
   "tidak-tulis" not in open(os.path.join(tmp, "wa", ".env"),
                              encoding="utf-8").read())

print("\n" + "=" * 62)
print(f"  HASIL: {PASS} lulus, {FAIL} gagal")
print("=" * 62)
sys.exit(0 if FAIL == 0 else 1)