"""Test untuk bridge GMAROKEZ <-> GMARBINI (tanpa perlu token Discord).

Jalankan:  python bridge_test.py
"""

import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("BRIDGE_SECRET_KEY", "test-secret-key")

import bridge_api
from bridge_format import chunk_text, convert_embed_to_wa_text, strip_discord_tags

PASS, FAIL = 0, 0


def ok(label, condition, extra=""):
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f"  OK   {label}")
    else:
        FAIL += 1
        print(f"  X    {label}  {extra}")


class FakeEmbed:
    """Pengganti discord.Embed untuk menguji konverter."""

    def __init__(self, title=None, description=None, fields=None,
                 footer=None, author=None):
        self.title = title
        self.description = description
        self.fields = fields or []
        self.footer = type("F", (), {"text": footer})() if footer else None
        self.author = type("A", (), {"name": author})() if author else None


class FakeField:
    def __init__(self, name, value):
        self.name = name
        self.value = value


print("\n=== 1. KONVERSI MARKDOWN ===")
ok("bold **x** -> WA *x*",
   convert_embed_to_wa_text("**Tebal**") == "*Tebal*",
   convert_embed_to_wa_text("**Tebal**"))
ok("italic *x* -> WA _x_",
   convert_embed_to_wa_text("*Miring*") == "_Miring_",
   convert_embed_to_wa_text("*Miring*"))
ok("underline __x__ -> WA _x_",
   convert_embed_to_wa_text("__Garis__") == "_Garis_")
ok("strike ~~x~~ -> WA ~x~",
   convert_embed_to_wa_text("~~Coret~~") == "~Coret~")
ok("heading ## -> WA bold",
   convert_embed_to_wa_text("## Judul") == "*Judul*")
ok("bullet - -> WA •",
   convert_embed_to_wa_text("- poin") == "• poin")
ok("link markdown -> teks (url)",
   convert_embed_to_wa_text("[docs](https://x.com)") == "docs (https://x.com)")

print("\n=== 2. TAG DISCORD DIBERSIHKAN ===")
ok("user mention <@123> -> Hunter",
   "<@123>" not in strip_discord_tags("Hai <@123>"))
ok("nickname mention <@!123> -> Hunter",
   "<@!123>" not in strip_discord_tags("<@!123>"))
ok("channel <#123> hilang",
   "<#123>" not in strip_discord_tags("di <#123>"))
ok("role <@&123> hilang",
   "<@&123>" not in strip_discord_tags("role <@&123>"))
ok("custom emoji <:nama:123> hilang",
   "<:nama:123>" not in strip_discord_tags("hi <:nama:123>"))
ok("sisa tidak ada kurung sudut Discord",
   "<" not in strip_discord_tags("a <@1> <:x:2> <#3> <t:1:F>"))

future_ts = int(__import__("time").time()) + 7200
ok("timestamp <t:..:R> -> teks relatif",
   "dalam" in convert_embed_to_wa_text(f"<t:{future_ts}:R>"),
   convert_embed_to_wa_text(f"<t:{future_ts}:R>"))
ok("timestamp <t:..:F> -> tanggal",
   "/" in convert_embed_to_wa_text(f"<t:{future_ts}:F>"))
ok("timestamp tidak lagi jadi tag",
   "<t:" not in convert_embed_to_wa_text(f"<t:{future_ts}:R>"))

print("\n=== 3. KODE SPESIAL TIDAK DI-RENDER ===")
ok("inline code tetap backtick",
   convert_embed_to_wa_text("`a **b** c`") == "`a **b** c`",
   convert_embed_to_wa_text("`a **b** c`"))
ok("code fence tetap utuh",
   "```" in convert_embed_to_wa_text("```py\nprint(1)\n```"))

print("\n=== 4. EMBED -> TEKS WA ===")
embed = FakeEmbed(
    title="Kartu Hunter",
    description="Profil **ZGSX**",
    fields=[FakeField("Koin", "**1000**"), FakeField("Bank", "0")],
    footer="Saldo: 1000",
)
out = convert_embed_to_wa_text(embed)
ok("judul ikut", "Kartu Hunter" in out)
ok("deskripsi ikut", "ZGSX" in out)
ok("nama field ikut", "Koin" in out and "Bank" in out)
ok("footer ikut", "Saldo: 1000" in out)
ok("embed tidakThrow pada field kosong",
   convert_embed_to_wa_text(FakeEmbed(fields=[FakeField("", ""), FakeField("A", "")])) != "")
ok("embed None -> string kosong", convert_embed_to_wa_text(None) == "")
ok("string kosong aman", convert_embed_to_wa_text("") == "")
ok("list dicampur", "satu" in convert_embed_to_wa_text(["satu", FakeEmbed(title="dua")]))

print("\n=== 5. CHUNKING ===")
long_text = "baris\n" * 2000
chunks = chunk_text(long_text)
ok("pecah jadi beberapa chunk", len(chunks) > 1)
ok("semua chunk <= 3500", all(len(c) <= 3500 for c in chunks),
   max(len(c) for c in chunks))
ok("isi utuh setelah digabung",
   chunks[0].replace("\n", "") + "".join(c.replace("\n", "") for c in chunks[1:])
   == long_text.replace("\n", ""))
ok("teks pendek jadi 1 chunk", len(chunk_text("halo")) == 1)
ok("teks kosong jadi 0 chunk", chunk_text("") == [])

print("\n=== 6. WHITELIST & BLACKLIST ===")
for name in ("profile", "inventory", "bank", "shop", "recipes",
             "achievements", "leaderboard", "title", "monster", "cmd"):
    ok(f"whitelist '{name}'", name in bridge_api.ALLOWED_COMMANDS)

# --- GERBANG OPSI A: command yang menulis state TIDAK BOLEH di whitelist ---
for name in ("quest", "hunt", "roll"):
    ok(f"'{name}' dikeluarkan dari whitelist",
       name not in bridge_api.ALLOWED_COMMANDS)
    ok(f"'{name}' terdaftar di WRITE_COMMANDS",
       name in bridge_api.WRITE_COMMANDS)
ok("tidak ada command yang ada di dua daftar",
   not (set(bridge_api.ALLOWED_COMMANDS) & set(bridge_api.WRITE_COMMANDS)))

for name in ("minesweeper", "billiard", "quiz", "sysadmin", "puja",
             "build_super_server", "duel", "party"):
    ok(f"blacklist '{name}'", name in bridge_api.BLOCKED_COMMANDS)

ok("tidak ada command yang dua-duanya",
   not (set(bridge_api.ALLOWED_COMMANDS) & set(bridge_api.BLOCKED_COMMANDS)))
ok("semua target command punya handler di Discord",
   set(bridge_api.ALLOWED_COMMANDS.values()) <= {
       "zenith_profile", "inventory", "bank", "shop", "recipes",
       "achievements", "leaderboard", "title", "monster", "cmd",
   })
ok("command yang menulis state tidak ikut whitelist",
   not (set(bridge_api.ALLOWED_COMMANDS.values()) & {"quest_board", "hunt", "roll_gacha"}))

print("\n=== 7. KONVERSI NOMOR WA -> ID ===")
uid = bridge_api.wa_number_to_id("6281234567890")
ok("hasilnya int", isinstance(uid, int))
ok("panjang 16 digit", len(str(uid)) == 16, str(uid))
ok("deterministik", uid == bridge_api.wa_number_to_id("6281234567890"))
ok("beda nomor -> beda id",
   uid != bridge_api.wa_number_to_id("6281999999999"))
ok("tidak bentrok dengan snowflake Discord (17-19 digit)",
   not (10 ** 16 <= uid < 10 ** 19))

try:
    bridge_api.wa_number_to_id("abc")
    ok("tolak nomor tanpa digit", False, "tidak melempar error")
except ValueError:
    ok("tolak nomor tanpa digit", True)

print("\n=== 7b. NAMESPACE ID (anti-tabrakan snowflake Discord) ===")
ok("WA_ID_BASE 16 digit", len(str(bridge_api.WA_ID_BASE)) == 16,
   str(bridge_api.WA_ID_BASE))
ok("rentang ~1e15 nilai",
   abs((bridge_api.WA_ID_MAX - bridge_api.WA_ID_MIN) - (10 ** 15 - 1)) < 2,
   str(bridge_api.WA_ID_MAX - bridge_api.WA_ID_MIN))
ok("batas atas tetap 16 digit",
   len(str(bridge_api.WA_ID_MAX)) == 16, str(bridge_api.WA_ID_MAX))
ok("seluruh rentang di bawah 1e16 (tidak masuk zona snowflake)",
   bridge_api.WA_ID_MAX < 10 ** 16)
ok("tidak ada ID bridge yang 17+ digit",
   all(len(str(bridge_api.wa_number_to_id(n))) == 16
       for n in ("1", "6281234567890", "999999999999999")))

# Snowflake Discord asli (CREATOR_USER_ID, zenith_features.py:52) tidak
# boleh pernah tertimpa oleh ID bridge.
ok("snowflake creator tidak masuk namespace",
   not bridge_api.is_bridge_id(478506609161535488))
ok("nomor bridge tidak menghasilkan snowflake creator",
   bridge_api.wa_number_to_id("6281234567890") != 478506609161535488)
ok("is_bridge_id true untuk ID bridge",
   bridge_api.is_bridge_id(bridge_api.wa_number_to_id("6281234567890")))
ok("is_bridge_id false untuk user Discord biasa",
   not bridge_api.is_bridge_id(12345678901234567))
ok("is_bridge_id false untuk non-numerik",
   not bridge_api.is_bridge_id("ZGSX_62812"))

ok("round-trip nomor -> id -> nomor",
   bridge_api.bridge_id_to_wa_number(
       bridge_api.wa_number_to_id("6281234567890")) == "6281234567890")
ok("format +62 diringkas spasi & strip non-digit",
   bridge_api.wa_number_to_id("+62-0812-3456-789")
   == bridge_api.wa_number_to_id("6208123456789"));
ok("format lokal leading-0 dibuang agar konsisten",
   bridge_api.wa_number_to_id("0812-3456-7890")
   == bridge_api.wa_number_to_id("81234567890"));
ok("whitespace tidak berpengaruh",
   bridge_api.wa_number_to_id(" 6281234567890 ")
   == bridge_api.wa_number_to_id("6281234567890"))

for bad in ("1" * 16, "9" * 20):
    try:
        bridge_api.wa_number_to_id(bad)
        ok(f"tolak nomor {len(bad)} digit", False, "tidak melempar error")
    except ValueError:
        ok(f"tolak nomor {len(bad)} digit", True)

# Sifat yang WAJIB dipertahankan oleh kode bot:
ok("ID bridge bisa modulo (automotive.py:298 pakai % 6)",
   isinstance(bridge_api.wa_number_to_id("6281234567890") % 6, int))

print("\n=== 7c. AUDIT KEKUATAN SECRET ===")
for value, level in (("", "none"), ("pendek", "weak"),
                     ("a" * 40, "fair"), ("a" * 64, "strong")):
    os.environ["BRIDGE_SECRET_KEY"] = value
    info = bridge_api.secret_strength()
    ok(f"secret '{level}' terdeteksi", info["level"] == level, info["level"])
    ok(f"secret '{level}' panjang benar", info["length"] == len(value))

os.environ["BRIDGE_SECRET_KEY"] = "a" * 64
ok("secret 64 karakter -> strong & usable",
   bridge_api.secret_strength()["level"] == "strong"
   and bridge_api.secret_strength()["usable"] is True)
os.environ["BRIDGE_SECRET_KEY"] = "a" * 10
ok("secret pendek -> usable false", bridge_api.secret_strength()["usable"] is False)
ok("secret kosong -> ada peringatan",
   bool(bridge_api.secret_strength()["warning"]))
os.environ["BRIDGE_SECRET_KEY"] = "test-secret-key"

print("\n=== 8. VALIDASI TOKEN ===")
os.environ["BRIDGE_SECRET_KEY"] = "secret-abc"
ok("token benar diterima", bridge_api.is_secret_valid("secret-abc"))
ok("token salah ditolak", not bridge_api.is_secret_valid("secret-abd"))
ok("token kosong ditolak", not bridge_api.is_secret_valid(""))
del os.environ["BRIDGE_SECRET_KEY"]
ok("tanpa secret di env -> semua ditolak",
   not bridge_api.is_secret_valid("apa saja"))
os.environ["BRIDGE_SECRET_KEY"] = "test-secret-key"

print("\n=== 9. ROUTE FLASK (401 / 400 / 403) ===")
client = bridge_api.app.test_client()

resp = client.post("/api/v1/bridge/execute", json={})
ok("tanpa token -> 401", resp.status_code == 401, resp.status_code)

hdr = {"x-bridge-token": "test-secret-key"}
resp = client.post("/api/v1/bridge/execute", json={}, headers=hdr)
ok("body kosong -> 400", resp.status_code == 400, resp.status_code)

resp = client.post("/api/v1/bridge/execute",
                   json={"command": "hack", "sender": "628123"},
                   headers=hdr)
ok("command di luar whitelist -> 403", resp.status_code == 403, resp.status_code)

resp = client.post("/api/v1/bridge/execute",
                   json={"command": "minesweeper", "sender": "628123"},
                   headers=hdr)
ok("command blacklist -> 403", resp.status_code == 403, resp.status_code)

resp = client.post("/api/v1/bridge/execute",
                   json={"command": "profile", "sender": "abc"},
                   headers=hdr)
ok("nomor invalid -> 400", resp.status_code == 400, resp.status_code)

resp = client.post("/api/v1/bridge/execute",
                   json={"command": "profile", "sender": "628123"},
                   headers=hdr)
ok("bot belum siap -> 503", resp.status_code == 503, resp.status_code)
ok("balasan 503 punya pesan",
   resp.get_json().get("response", "") != "")
ok("tidak bocorkan traceback",
   "Traceback" not in resp.get_data(as_text=True))

resp = client.get("/health")
ok("health -> 200", resp.status_code == 200)
health_data = resp.get_json()
ok("health laporkan bot belum siap",
   health_data.get("bot_ready") is False)
ok("health audit secret", "bridge_secret" in health_data)
ok("health laporkan namespace WA",
   health_data.get("wa_namespace", {}).get("digits") == 16)
ok("health laporkan command yang diizinkan",
   isinstance(health_data.get("allowed_commands"), list)
   and "profile" in health_data["allowed_commands"])
ok("health tidak bocorkan secret",
   os.environ["BRIDGE_SECRET_KEY"] not in resp.get_data(as_text=True))

print("\n=== 10. RATE LIMIT ===")
bridge_api._rate_state.clear()
for i in range(bridge_api.RATE_LIMIT_MAX):
    bridge_api.rate_limit_ok("user-a")
ok("melebihi batas -> ditolak", not bridge_api.rate_limit_ok("user-a"))
ok("user lain tidak terpengaruh", bridge_api.rate_limit_ok("user-b"))

print("\n=== 11. PEMETAAN ARGUMEN KE SIGNATURE COMMAND ===")


class FakeCmd:
    def __init__(self, callback):
        self.callback = callback


def _sig_achievements(ctx, game=None, page: int = 1):
    return game, page


def _sig_hunt(ctx, *, monster_name=None):
    return monster_name


def _sig_profile(ctx, target=None):
    return target


def _sig_int(ctx, amount: int = 0):
    return amount


pos, kw = bridge_api._build_call_args(FakeCmd(_sig_achievements), ["monster_hunter", "2"])
ok("achievements: dua argumen positional, page jadi int",
   pos == ["monster_hunter", 2] and kw == {}, f"{pos} {kw}")

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_hunt), ["Rathalos"])
ok("hunt: keyword-only monster_name",
   kw == {"monster_name": "Rathalos"} and pos == [], f"{pos} {kw}")

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_hunt), [])
ok("hunt tanpa argumen tetap aman", kw == {} and pos == [])

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_profile), ["nama"])
ok("profile: parameter Member dilewati", pos == [] and kw == {})

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_int), ["500"])
ok("parameter int dikonversi", pos == [500], str(pos))

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_int), ["abc"])
ok("int non-numeric tidak crash", pos == ["abc"])

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_achievements), [])
ok("tanpa argumen -> kosong", pos == [] and kw == {})

pos, kw = bridge_api._build_call_args(FakeCmd(_sig_hunt), ["a", "b", "c"])
ok("argumen berlebih diabaikan", len(pos) + len(kw) == 1)

ok("hunt & roll TIDAK masuk whitelist (kalian menulis state)",
   "hunt" not in bridge_api.ALLOWED_COMMANDS
   and "roll" not in bridge_api.ALLOWED_COMMANDS)

print("\n=== 12. FAKE CONTEXT (tanpa discord.py) ===")
ctx = bridge_api.FakeContext(bot=None, uid=9000000000000123, name="Tester")


async def _send_flow():
    await ctx.send(content="halo **dunia**")
    await ctx.send(embed=FakeEmbed(title="Judul", description="Isi"))
    # view harus diabaikan tanpa error
    await ctx.send(embed=FakeEmbed(title="V"), view=object())
    return ctx.collected_text()


text = asyncio.run(_send_flow())
ok("konten tertangkap", "halo" in text)
ok("embed jadi teks", "Judul" in text and "Isi" in text)
ok("bold terkonversi", "*dunia*" in text)
ok("author punya display_avatar.url",
   hasattr(ctx.author.display_avatar, "url"))
ok("author bukan bot", ctx.author.bot is False)
ok("guild None (WA tidak punya guild)", ctx.guild is None)
ok("mention tersedia", ctx.author.mention.startswith("<@"))

msg = asyncio.run(ctx.send(content="x"))
ok("send() mengembalikan objek", msg is not None)
ok("objek punya .id", hasattr(msg, "id"))
ok("objek punya .delete()", asyncio.iscoroutinefunction(msg.delete))

print("\n" + "=" * 58)
print(f"  HASIL: {PASS} lulus, {FAIL} gagal")
print("=" * 58)
sys.exit(0 if FAIL == 0 else 1)