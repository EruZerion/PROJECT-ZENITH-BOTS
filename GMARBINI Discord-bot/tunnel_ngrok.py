"""Provider tunnel ngrok berbasis pyngrok, dipasang ke keep_alive.

Modul ini sengaja terpisah supaya file keep_alive.py tetap ringkas dan
logika provider subprocess (cloudflared/localtunnel/serveo) tidak tersentuh.

pyngrok berbeda fundamental dari provider lain: bukan subprocess, tapi
library in-process yang mengembalikan URL LANGSUNG saat tunnel dibuat.
Supaya `restart_tunnel()`, watchdog, dan health monitor di keep_alive.py
tetap bekerja tanpa perubahan, `NgrokProcess` meniru antarmuka
`subprocess.Popen` (poll / wait / terminate / kill / stdout).
"""

import os


NGROK_TOKEN = os.environ.get("NGROK_AUTHTOKEN", "").strip()

# Domain resmi ngrok.
# PENTING: free tier modern memakai `*.ngrok-free.dev`, BUKAN `*.ngrok.io`.
# Keduanya didaftarkan karena pyngrok / ngrok-agent dari versi berbeda bisa
# menghasilkan domain yang berbeda juga.
# Catatan keamanan: selalu dicocokkan dengan endswith("." + suffix) di
# _normalize_url supaya domain penipu seperti "evil-ngrok.io" tidak lolos.
NGROK_FREE_SUFFIXES = (
    "ngrok-free.dev",
    "ngrok.io",
    "ngrok-free.app",
    "ngrok.app",
)

# Suffix yang dikembalikan ke keep_alive untuk labelling + host check.
NGROK_HOST_SUFFIX = "ngrok-free.dev"


class NgrokProcess:
    """Pembungkus tunnel ngrok agar kompatibel dengan alur subprocess.

    `poll()` selalu mengembalikan None (artinya "masih hidup") karena
    pyngrok tidak mengekspos handle subprocess. `terminate()` yang
    benar-benar mematikan tunnel lewat ngrok.disconnect() + ngrok.kill().
    """

    def __init__(self, public_url):
        self.public_url = public_url
        self.returncode = None
        # Sengaja None: keep_alive._reader() akan langsung return karena
        # stream kosong, sementara URL sudah diketahui sejak tunnel dibuat.
        self.stdout = None
        self.stderr = None
        self.pid = None
        self._alive = True

    # --- antarmuka subprocess.Popen -------------------------------
    def poll(self):
        return None if self._alive else 0

    def wait(self, timeout=None):  # noqa: ARG002
        return self.returncode

    def terminate(self):
        self._stop()

    def kill(self):
        self._stop()

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):  # noqa: ANN002
        self._stop()
        return False

    # --- internal -------------------------------------------------
    def _stop(self):
        if not self._alive:
            return
        self._alive = False
        try:
            from pyngrok import ngrok
        except Exception:  # noqa: BLE001
            return
        for action in (
            lambda: ngrok.disconnect(self.public_url),
            ngrok.kill,
        ):
            try:
                action()
            except Exception:  # noqa: BLE001
                pass


def _normalize_url(raw):
    """Pastikan URL tunnel memakai https dan host ngrok asli.

    Mengembalikan None kalau URL tidak valid (bukanhttps, atau host bukan
    subdomain resmi ngrok).
    """
    if not raw:
        return None
    url = str(raw).strip()
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    if not url.startswith("https://"):
        return None
    host = url.split("://", 1)[1].split("/", 1)[0].split(":")[0].lower()
    # Tunnel ngrok selalu punya subdomain acak (mis. a1b2c3.ngrok-free.dev).
    # Domain polos `ngrok.io` adalah situs utama, BUKAN tunnel -> ditolak.
    if not any(host.endswith("." + s) for s in NGROK_FREE_SUFFIXES):
        return None
    return url


def spawn_ngrok(port, token=None):
    """Buka tunnel ngrok ke `port`. Return (NgrokProcess, host_suffix).

    Raises:
        FileNotFoundError : pyngrok belum terpasang atau token kosong.
        RuntimeError      : ngrok menolak token / kuota habis / jaringan gagal.
    """
    token = (token if token is not None else NGROK_TOKEN) or ""
    if not token:
        raise FileNotFoundError("NGROK_AUTHTOKEN belum di-set di .env")

    try:
        from pyngrok import ngrok
    except ImportError as exc:
        raise FileNotFoundError(
            "pyngrok belum terpasang (pip install pyngrok)"
        ) from exc

    try:
        ngrok.set_auth_token(token)
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(f"ngrok menolak authtoken: {exc}") from exc

    try:
        tunnel = ngrok.connect(addr=f"localhost:{port}")
    except Exception as exc:  # noqa: BLE001
        # kuota habis, authtoken dicabut, atau agent gagal start.
        raise RuntimeError(f"gagal membuka tunnel ngrok: {exc}") from exc

    raw_url = getattr(tunnel, "public_url", None) or str(tunnel)
    url = _normalize_url(raw_url)
    if not url:
        raise RuntimeError(f"ngrok mengembalikan URL tidak valid: {raw_url!r}")

    # Label provider memakai suffix yang benar-benar dipakai URL ini, supaya
    # /health dan log akurat di environment mana pun.
    host = url.split("://", 1)[1].split("/", 1)[0].lower()
    suffix = next(
        (s for s in NGROK_FREE_SUFFIXES if host.endswith("." + s)),
        NGROK_HOST_SUFFIX,
    )
    return NgrokProcess(url), suffix
