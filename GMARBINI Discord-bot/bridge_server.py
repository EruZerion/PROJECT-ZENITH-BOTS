"""Entry point untuk hosting permanen (Render / Railway / Koyeb).

Kenapa file ini perlu?
----------------------
Bot Discord Butuh koneksi WebSocket Gateway yang BERTAHAN. Platform
free-tier hosting web biasanya tidak cocok untuk itu karena:
  - Render/Railway menjalankan proses web, dan proses akan di-sleep
    kalau tidak ada trafik -> Gateway Discord terputus.
  - Foreground process harus web server-nya, bukan bot loop-nya.

Solusi: jalankan KEDUA hal di satu proses Python:
  1. Thread terpisah  -> Flask API bridge (port $PORT).
  2. Foreground/main  -> bot Discord (loop async) + watchdog tunnel.

`python bridge_server.py` = cara start untuk Render/Railway/Koyeb.
`python main.py`          = tetap untuk Discloud / lokal.
"""

import logging
import os
import sys
import threading

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("bridge_server")


def main():
    from bridge_env import load_env_file

    load_env_file()

    token = os.environ.get("DISCORD_TOKEN", "").strip()
    if not token:
        logger.error(
            "DISCORD_TOKEN belum di-set. Isi lewat dashboard hosting "
            "(Environment Variables), bukan file .env di repo."
        )
        sys.exit(1)

    # -----------------------------------------------------------------
    # 1. Web server (Flask) di thread terpisah.
    #    Di platform hosting, PORT diberikan oleh platform (default 10000).
    # -----------------------------------------------------------------
    web_ok = False
    try:
        import keep_alive

        # Di cloud TIDAK perlu tunnel publik (sudah ada URL HTTPS platform),
        # jadi tunnel dimatikan kecuali diminta eksplisit.
        os.environ.setdefault("BRIDGE_TUNNEL", "none")

        threading.Thread(target=keep_alive.keep_alive, daemon=True).start()
        web_ok = True
        logger.info("Bridge API aktif (Flask, background thread)")
    except Exception as exc:  # noqa: BLE001
        logger.error("Gagal menyalakan web server: %s", exc)

    if not web_ok:
        logger.error("Web server wajib hidup agar platform bisa health-check.")
        sys.exit(1)

    # -----------------------------------------------------------------
    # 2. Health check loop: platform memanggil /health.
    # -----------------------------------------------------------------
    threading.Thread(target=_internal_keepalive, daemon=True).start()

    # -----------------------------------------------------------------
    # 3. Bot Discord jalan di foreground (main thread = event loop).
    # -----------------------------------------------------------------
    import discord
    from discord.ext import commands

    import zenith_features
    import zgsx_core_deployer

    intents = discord.Intents.default()
    intents.guilds = True
    intents.members = True
    intents.messages = True
    intents.message_content = True

    bot = commands.Bot(command_prefix="!", intents=intents, help_command=None)

    @bot.event
    async def setup_hook():
        logger.info("Memuat modul Zenith...")
        try:
            if hasattr(zgsx_core_deployer, "setup_core_commands"):
                await zgsx_core_deployer.setup_core_commands(bot)
        except Exception as exc:  # noqa: BLE001
            logger.error("zgsx_core_deployer gagal: %s", exc)
        try:
            await zenith_features.setup_zenith_commands(bot)
        except Exception as exc:  # noqa: BLE001
            logger.error("zenith_features gagal: %s", exc)

    @bot.event
    async def on_ready():
        logger.info("GMARBINI online: %s (%s guild)", bot.user.name, len(bot.guilds))
        try:
            import bridge_api

            bridge_api.bot = bot
            logger.info("Bridge API terpasang: %d command",
                        len(bridge_api.ALLOWED_COMMANDS))
            strength = bridge_api.secret_strength()
            logger.info("Secret: %s (%d karakter)",
                        strength["level"], strength["length"])
        except Exception as exc:  # noqa: BLE001
            logger.error("Bridge gagal terhubung: %s", exc)

    logger.info("Menjalankan bot Discord...")
    bot.run(token)


def _internal_keepalive():
    """Sesekali panggil /health sendiri supaya platform tidak tidur.

    Platform free-tier akan tidur kalau aplikasi tidak diakses
    > 15 menit. Request periodik ke endpoint sendiri mencegah itu.
    """
    import time
    import urllib.request

    port = os.environ.get("PORT", "8080")
    interval = 600  # 10 menit
    while True:
        time.sleep(interval)
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{port}/health")
            with urllib.request.urlopen(req, timeout=10) as resp:
                resp.read()
            logger.info("Self health-check OK (mencegah platform sleep)")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Self health-check gagal: %s", exc)


if __name__ == "__main__":
    main()
