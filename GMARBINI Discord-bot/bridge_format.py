"""Konverter output Discord -> teks WhatsApp.

Tujuan: mengubah `discord.Embed` dan string Discord (yang penuh markdown
Discord, timestamp tag, mention, dan custom emoji) menjadi teks polos yang
aman dan rapi ditampilkan di WhatsApp.

Aturan penting:
- WA TIDAK mengenal tag Discord sama sekali. Semua tag harus hilang.
- WA bold memakai `*teks*`, italic memakai `_teks_`.
- WA punya batas ~3800 karakter (lihat `clip()` di src/lib/format.js),
  jadi output dipecah jadi chunks maksimal 3500 karakter.
"""

import re
import unicodedata
from datetime import datetime

CHUNK_LIMIT = 3500

# -------------------------------------------------------------
# 1. PROTEKSI CODE BLOCK & INLINE CODE
# -------------------------------------------------------------
# Isi backtick TIDAK boleh di-convert markdown-nya. Kita ganti dulu
# dengan placeholder, konversi markdown, lalu kembalikan lagi.

_FENCE_RE = re.compile(r"```.*?```", re.DOTALL)
_INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
_PLACEHOLDER = "\x00CODE{}\x00"

# Simpan isi code agar tidak ikut di-mangles.
_CODE_STORE: list = []


def _protect_code(text: str) -> str:
    _CODE_STORE.clear()

    def _stash(match: re.Match) -> str:
        _CODE_STORE.append(match.group(0))
        return _PLACEHOLDER.format(len(_CODE_STORE) - 1)

    text = _FENCE_RE.sub(_stash, text)
    text = _INLINE_CODE_RE.sub(_stash, text)
    return text


def _restore_code(text: str) -> str:
    for index, original in enumerate(_CODE_STORE):
        text = text.replace(_PLACEHOLDER.format(index), original)
    _CODE_STORE.clear()
    return text


# -------------------------------------------------------------
# 2. TAG DISCORD -> TEKS WA
# -------------------------------------------------------------
_TS_RE = re.compile(r"<t:(-?\d+):([tTdDfFR])>")
# Nama emoji Discord bisa 1 karakter (mis. <:a:1>), jadi minimal 1.
_CUSTOM_EMOJI_RE = re.compile(r"<a?:([a-zA-Z0-9_]{1,32}):\d+>")
_ROLE_MENTION_RE = re.compile(r"<@&\d+>")
_CHANNEL_RE = re.compile(r"<#\d+>")
_NICK_MENTION_RE = re.compile(r"<@!\d+>")
_USER_MENTION_RE = re.compile(r"<@\d+>")

# Emoji Discord yang sering dipakai ZGSX tapi tidak ada padanannya di WA.
_EMOJI_FALLBACK = {
    "ZGSX": "☬",
    "coin": "🪙",
    "crown": "👑",
    "hunter": "🏹",
    "gem": "💠",
}


def _format_relative(target: datetime) -> str:
    """Format gaya Discord 'R' (relative) versi bahasa Indonesia."""
    delta = (target - datetime.now()).total_seconds()
    past = delta < 0
    seconds = int(abs(delta))

    if seconds < 60:
        value = f"{seconds} dtk"
    elif seconds < 3600:
        value = f"{seconds // 60} mnt"
    elif seconds < 86400:
        value = f"{seconds // 3600}j {(seconds % 3600) // 60}m"
    else:
        value = f"{seconds // 86400}h {(seconds % 86400) // 3600}j"
    return f"{value} yang lalu" if past else f"dalam {value}"


def _timestamp_to_text(match: re.Match) -> str:
    raw, style = match.group(1), match.group(2)
    try:
        moment = datetime.fromtimestamp(int(raw))
    except (ValueError, OSError, OverflowError):
        return ""

    if style == "R":
        return _format_relative(moment)
    if style in ("t", "T"):
        return moment.strftime("%H:%M")
    return moment.strftime("%d/%m/%Y %H:%M")


def _custom_emoji_to_text(match: re.Match) -> str:
    name = match.group(1)
    mapped = _EMOJI_FALLBACK.get(name) or _EMOJI_FALLBACK.get(name.lower())
    if mapped:
        return mapped
    try:
        return unicodedata.lookup(name.replace("_", " ").upper())
    except KeyError:
        return "•"


def strip_discord_tags(text: str) -> str:
    """Hapus semua tag khusus Discord yang tidak punya arti di WhatsApp."""
    if not text:
        return ""
    text = _TS_RE.sub(_timestamp_to_text, text)
    text = _CUSTOM_EMOJI_RE.sub(_custom_emoji_to_text, text)
    text = _NICK_MENTION_RE.sub("Hunter", text)
    text = _USER_MENTION_RE.sub("Hunter", text)
    text = _ROLE_MENTION_RE.sub("", text)
    text = _CHANNEL_RE.sub("", text)
    return text.strip()


# -------------------------------------------------------------
# 3. MARKDOWN DISCORD -> MARKDOWN WA
# -------------------------------------------------------------
# WA: *bold*, _italic_, ~strike~, `code`, ```block```

# Placeholder sementara untuk menjaga bold Discord agar tidak diubah lagi
# oleh regex italic.
_BOLD_PLACEHOLDER = "\x00BOLD{}\x00"


def _discord_markdown_to_wa(text: str) -> str:
    # PENTING: WA bold memakai `*` yang sama dengan italic Discord.
    # Kalau `**x**` dikonversi duluan jadi `*x*`, regex italic akan
    # mengubahnya lagi jadi `_x_`. Jadi bold dikunci dulu dengan
    # placeholder, baru dibuka setelah semua regex lain selesai.
    bold_slots = []

    def _stash_bold(match):
        bold_slots.append(match.group(1))
        return _BOLD_PLACEHOLDER.format(len(bold_slots) - 1)

    text = re.sub(r"\*\*(.+?)\*\*", _stash_bold, text, flags=re.DOTALL)
    text = re.sub(r"__(.+?)__", r"_\1_", text, flags=re.DOTALL)

    # Italic: `*x*` -> `_x_`. Lookaround mencegah placeholder ikut berubah.
    text = re.sub(r"(?<![\w*\\])\*([^*\n]+)\*(?![\w*])", r"_\1_", text)
    text = re.sub(r"~~(.+?)~~", r"~\1~", text, flags=re.DOTALL)
    # Spoiler Discord tidak ada padanannya -> dibungkus kurung.
    text = re.sub(r"\|\|(.+?)\|\|", r"[\1]", text, flags=re.DOTALL)
    # Heading markdown Discord -> bold WA.
    text = re.sub(r"^#{1,6}\s*(.+)$", r"*\1*", text, flags=re.MULTILINE)
    # Bullet Discord '- ' / '* ' -> bullet WA.
    text = re.sub(r"^[ \t]*[-*]\s+", "• ", text, flags=re.MULTILINE)
    # Link markdown -> "teks (url)".
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1 (\2)", text)

    # Buka kunci bold -> `*teks*` (bold WA).
    for index, inner in enumerate(bold_slots):
        text = text.replace(_BOLD_PLACEHOLDER.format(index), f"*{inner}*")

    return text


def convert_text_to_wa(text: str) -> str:
    """Ubah satu string Discord (markdown + tag) menjadi teks WhatsApp."""
    if not text:
        return ""
    guarded = _protect_code(str(text))
    guarded = strip_discord_tags(guarded)
    guarded = _discord_markdown_to_wa(guarded)
    return _restore_code(guarded).strip()


# -------------------------------------------------------------
# 4. EMBED DISCORD -> TEKS WA
# -------------------------------------------------------------

def _embed_field_lines(embed) -> list:
    lines = []
    for field in getattr(embed, "fields", []) or []:
        name = convert_text_to_wa(getattr(field, "name", "") or "")
        value = convert_text_to_wa(getattr(field, "value", "") or "")
        if name and value:
            lines.append(f"*{name}*\n{value}")
        elif value:
            lines.append(value)
        elif name:
            lines.append(f"*{name}*")
    return lines


def embed_to_text(embed) -> str:
    """Ubah satu `discord.Embed` menjadi blok teks WhatsApp."""
    if embed is None:
        return ""

    blocks = []

    title = convert_text_to_wa(getattr(embed, "title", "") or "")
    if title:
        blocks.append(f"*{title}*")

    author = getattr(embed, "author", None)
    if author is not None and getattr(author, "name", None):
        blocks.append(f"_{convert_text_to_wa(author.name)}_")

    description = convert_text_to_wa(getattr(embed, "description", "") or "")
    if description:
        blocks.append(description)

    fields = _embed_field_lines(embed)
    if fields:
        blocks.append("\n".join(fields))

    footer = getattr(embed, "footer", None)
    if footer is not None and getattr(footer, "text", None):
        blocks.append(f"_{convert_text_to_wa(footer.text)}_")

    return "\n\n".join(block for block in blocks if block).strip()


def convert_embed_to_wa_text(embed_or_text) -> str:
    """Penerjemah utama: terima `discord.Embed`, string, atau list campuran.

    Mengembalikan string WA yang sudah bersih dari tag Discord.
    """
    if embed_or_text is None:
        return ""

    if isinstance(embed_or_text, str):
        return convert_text_to_wa(embed_or_text)

    if isinstance(embed_or_text, (list, tuple)):
        parts = [convert_embed_to_wa_text(item) for item in embed_or_text]
        return "\n\n".join(part for part in parts if part).strip()

    # Harusnya objek discord.Embed (punya atribut .title / .fields).
    if hasattr(embed_or_text, "title") or hasattr(embed_or_text, "fields"):
        return embed_to_text(embed_or_text)

    return convert_text_to_wa(str(embed_or_text))


# -------------------------------------------------------------
# 5. PEMECAHAN CHUNK (batas WA sekitar 3800 karakter)
# -------------------------------------------------------------

def chunk_text(text: str, limit: int = CHUNK_LIMIT) -> list:
    """Pecah teks panjang jadi daftar chunk <= limit karakter.

    Memotong di batas baris/space agar emoji tidak terpotong jadi rusak.
    """
    if not text:
        return []

    remaining = text
    chunks = []

    while len(remaining) > limit:
        window = remaining[:limit]
        cut = window.rfind("\n")
        if cut < limit // 2:
            cut = window.rfind(" ")
        if cut <= 0:
            cut = limit
        chunks.append(remaining[:cut].rstrip())
        remaining = remaining[cut:].lstrip()

    tail = remaining.strip()
    if tail:
        chunks.append(tail)

    return chunks or [text]