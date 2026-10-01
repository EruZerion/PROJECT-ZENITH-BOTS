"""Smoke test end-to-end: Flask nyata + bot Discord tiruan.

Meniru loop bot sungguhan supaya alur `run_coroutine_threadsafe` benar-benar
teruji (bukan hanya unit test).

Jalankan: python smoke_test.py
"""

import asyncio
import os
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bridge_env import load_env_file

load_env_file()

import bridge_api
from bridge_api import FakeContext


class FakeEmbed:
    def __init__(self, title=None, description=None, fields=None, footer=None):
        self.title = title
        self.description = description
        self.fields = fields or []
        self.footer = type("F", (), {"text": footer})() if footer else None
        self.author = None


class FakeField:
    def __init__(self, name, value):
        self.name = name
        self.value = value


async def cmd_zenith_profile(ctx):
    """Meniru `zenith_profile` (zenith_features.py:4559) — versi disederhanakan."""
    uid = ctx.author.id
    embed = FakeEmbed(
        title=f"💳 HUNTER CITIZEN CARD",
        description=f"**{ctx.author.display_name}** · ID `{uid}`",
        fields=[
            FakeField("👤 Hunter Name", f"`{ctx.author.name}`"),
            FakeField("💰 Zen Coins", "**1.000 🪙**"),
            FakeField("👑 Hunter Title", "Belum dilengkapi"),
        ],
        footer="Saldo: 1000 Zen Coins",
    )
    await ctx.send(embed=embed)
    await ctx.send("📌 Ingat: `!zprofile` juga bisa dibuka di Discord.")


async def cmd_shop_catalog(ctx):
    """Meniru `show_shop` — katalog read-only + timestamp Discord."""
    future = int(time.time()) + 3600
    embed = FakeEmbed(
        title="🛒 ZENITH SHOP",
        description="Katalog resmi guild.",
        fields=[
            FakeField("⚔️ Consumables", "**Potion** — 150 🪙"),
            FakeField("📅 Refresh", f" Update <t:{future}:R>."),
        ],
        footer="Total 42 barang tersedia",
    )
    await ctx.send(embed=embed)

async def cmd_quest_board(ctx):
    """Meniru `quest_board` — pakai <t:..:R> timestamp Discord."""
    future = int(time.time()) + 3600
    embed = FakeEmbed(
        title="📜 GUILD QUEST BOARD",
        description="Daily dan weekly tetap berjalan.",
        fields=[
            FakeField("🌞 Daily", "**Kill 3 monster** — `2/3` • 150 🪙"),
            FakeField("⚡ Quick Daily", f" Berganti <t:{future}:R>."),
        ],
        footer="Saldo: 1000 Zen Coins",
    )
    await ctx.send(embed=embed)


class FakeCommand:
    def __init__(self, callback, name):
        self.callback = callback
        self.name = name


class FakeBot:
    """Bot tiruan yang benar-benar punya event loop."""

    def __init__(self):
        self.loop = asyncio.new_event_loop()
        self._commands = {
            "zenith_profile": FakeCommand(cmd_zenith_profile, "zenith_profile"),
            "shop": FakeCommand(cmd_shop_catalog, "shop"),
        }
        self._ready = True
        threading.Thread(target=self._run_loop, daemon=True).start()
        time.sleep(0.2)

    def _run_loop(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_forever()

    def get_command(self, name):
        return self._commands.get(name)

    def is_ready(self):
        return self._ready

    @property
    def commands(self):
        return self._commands


PASS = FAIL = 0


def ok(label, condition, extra=""):
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f"  OK   {label}")
    else:
        FAIL += 1
        print(f"  X    {label}  {extra}")


def main():
    print("\n=== SMOKE TEST END-TO-END (Flask + bot loop nyata) ===\n")

    token = os.environ.get("BRIDGE_SECRET_KEY", "")
    print(f"  Secret: len={len(token)}")

    bridge_api.bot = FakeBot()
    bridge_api._rate_state.clear()

    client = bridge_api.app.test_client()
    hdr = {"x-bridge-token": token}

    print("\n--- A. Profil dari WhatsApp ---")
    resp = client.post(
        "/api/v1/bridge/execute",
        json={"command": "profile", "sender": "6281234567890",
              "name": "Raka", "args": []},
        headers=hdr,
    )
    ok("HTTP 200", resp.status_code == 200, str(resp.status_code))
    data = resp.get_json()
    ok("status success", data["status"] == "success")
    ok("command dikembalikan", data["command"] == "profile")
    text = "\n".join(data["response"])
    print("\n  >>> BALASAN KE WHATSAPP:")
    for line in text.splitlines():
        print("      " + line)
    print()

    ok("nama WA masuk ke output", "Raka" in text)
    ok("koin terformat", "1.000" in text)
    ok("nama field jadi bold WA", "Hunter Name*" in text)
    ok("nilai **bold** -> *bold* WA", "*1.000" in text and "**" not in text)
    ok("backtick inline code utuh", "`Raka`" in text)
    ok("footer ikut", "Saldo: 1000" in text)
    ok("tidak ada tag Discord", "<@" not in text and "<t:" not in text)
    ok("tidak ada ** yg tertinggal", "**" not in text)
    ok("semua chunk <= 3500", all(len(c) <= 3500 for c in data["response"]))
    ok("user_id 16 digit muncul",
       str(bridge_api.wa_number_to_id("6281234567890")) in text)

    print("\n--- B. Quest Board (dengan timestamp Discord) ---")
    resp = client.post(
        "/api/v1/bridge/execute",
        json={"command": "shop", "sender": "6281234567890", "args": []},
        headers=hdr,
    )
    ok("HTTP 200", resp.status_code == 200)
    quest_text = "\n".join(resp.get_json()["response"])
    print("\n  >>> BALASAN KE WHATSAPP:")
    for line in quest_text.splitlines():
        print("      " + line)
    print()
    ok("timestamp <t:..:R> jadi teks relatif",
       "dalam" in quest_text or "yang lalu" in quest_text, quest_text)
    ok("tidak ada tag <t:> tersisa", "<t:" not in quest_text)

    print("\n--- C. Determinisme & isolasi antar user ---")
    resp1 = client.post(
        "/api/v1/bridge/execute",
        json={"command": "profile", "sender": "6281234567890", "name": "Raka"},
        headers=hdr)
    resp2 = client.post(
        "/api/v1/bridge/execute",
        json={"command": "profile", "sender": "6289999999999", "name": "Dimas"},
        headers=hdr)
    t1 = "\n".join(resp1.get_json()["response"])
    t2 = "\n".join(resp2.get_json()["response"])
    ok("user A != user B", "Raka" in t1 and "Dimas" in t2)
    ok("ID A != ID B",
       str(bridge_api.wa_number_to_id("6281234567890"))
       != str(bridge_api.wa_number_to_id("6289999999999")))

    resp3 = client.post(
        "/api/v1/bridge/execute",
        json={"command": "profile", "sender": "6281234567890", "name": "Raka"},
        headers=hdr)
    ok("user sama -> ID sama (progres konsisten)",
       "\n".join(resp3.get_json()["response"]) == t1)

    print("\n--- D. Keamanan ---")
    bad = client.post("/api/v1/bridge/execute",
                      json={"command": "profile", "sender": "628123"},
                      headers={"x-bridge-token": "salah"})
    ok("token salah -> 401", bad.status_code == 401)
    ok("secret tidak bocor di body",
       token not in bad.get_data(as_text=True))

    blk = client.post("/api/v1/bridge/execute",
                      json={"command": "minesweeper", "sender": "628123"},
                      headers=hdr)
    ok("minesweeper ditolak -> 403", blk.status_code == 403)
    ok("pesan jelas untuk user WA",
       "tidak tersedia" in blk.get_json()["response"])

    admin = client.post("/api/v1/bridge/execute",
                        json={"command": "sysadmin", "sender": "628123"},
                        headers=hdr)
    ok("sysadmin ditolak -> 403", admin.status_code == 403)

    print("\n--- E. Rate limit end-to-end ---")
    bridge_api._rate_state.clear()
    codes = []
    for _ in range(bridge_api.RATE_LIMIT_MAX + 3):
        r = client.post("/api/v1/bridge/execute",
                        json={"command": "profile", "sender": "628555000111"},
                        headers=hdr)
        codes.append(r.status_code)
    ok("request sebelum batas tetap 200",
       all(c == 200 for c in codes[:bridge_api.RATE_LIMIT_MAX]))
    ok("request setelah batas -> 429",
       all(c == 429 for c in codes[bridge_api.RATE_LIMIT_MAX:]),
       str(codes))

    print("\n--- F. Health ---")
    health = client.get("/health").get_json()
    print("  " + str({k: health[k] for k in
                      ("status", "bot_ready", "bridge_secret", "wa_namespace")}))
    ok("bot_ready true", health["bot_ready"] is True)
    ok("secret level strong", health["bridge_secret"]["level"] == "strong")
    ok("namespace 16 digit", health["wa_namespace"]["digits"] == 16)

    print("\n" + "=" * 60)
    print(f"  HASIL SMOKE TEST: {PASS} lulus, {FAIL} gagal")
    print("=" * 60)
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    sys.exit(main())