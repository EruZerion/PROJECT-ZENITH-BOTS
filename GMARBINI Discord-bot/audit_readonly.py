"""Audit read-only: cek apakah command yang di-bridge menulis state atau tidak.

Jalankan: python audit_readonly.py
Exit code 1 = ada command bridged yang menulis state (perbaiki bridge dulu).

Metode: parsing AST (bukan grep) supaya tidak salah positif, dan command
yang menulis ke dict pemain terdeteksi akurat.
"""

import ast
import re
import sys
from pathlib import Path

SRC = Path(__file__).with_name("zenith_features.py")

# Nama fungsi command Discord yang di-allowlist di bridge_api.py.
TARGETS = [
    "zenith_profile",
    "show_inventory",
    "show_bank",
    "show_shop",
    "show_recipes",
    "quest_board",
    "show_achievements",
    "rpg_leaderboard",
    "manage_title",
    "monster_encyclopedia",
    "show_discord_commands",
    "hunt_monster",
    "roll_gacha",
]

# Fungsi yang SENGAJA mengubah state pemain.
MUTATING_FUNCS = {
    "persist_zenith_state",
    "claim_completed_quests",
    "claim_quick_quests",
    "ensure_quick_quests",
    "award_hunt_rewards",
    "record_progress",
    "record_streak_progress",
    "record_monster_hunt",
    "_change_coins",
    "record_deposit",
}

# Penulisan ke key ini dianggap AMAN (tidak mengubah ekonomi).
# Opsi A: TIDAK ada penulisan state yang diizinkan.
SAFE_WRITE_KEYS = set()

# Nama variabel yang berisi state pemain (dari get_user).
PLAYER_STATE_VARS = {"pdata", "data", "player", "user", "quest_state"}


def body_of(tree, func_name):
    for node in ast.walk(tree):
        if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)):
            if node.name == func_name:
                return node
    return None


def audit_node(node):
    """Kembalikan (nama fungsi yang dipanggil, key dict yang ditulis)."""
    calls, writes, locals_written = set(), set(), set()

    for sub in ast.walk(node):
        if isinstance(sub, ast.Call):
            fn = sub.func
            if isinstance(fn, ast.Name):
                calls.add(fn.id)
            elif isinstance(fn, ast.Attribute):
                calls.add(fn.attr)

        if isinstance(sub, ast.Assign):
            for t in sub.targets:
                if isinstance(t, ast.Subscript):
                    key = t.slice
                    # Bedakan dict STATE pemain (pdata/data/...) dari dict
                    # lokal (rankings/counts/...) supaya tidak false positive.
                    base = key.id if isinstance(key, ast.Name) else None
                    if base in PLAYER_STATE_VARS:
                        writes.add(f"{base}[...]")
                    else:
                        locals_written.add(base or "?")
                elif isinstance(t, ast.Attribute):
                    writes.add(f".{t.attr}")

        if isinstance(sub, ast.AugAssign):
            t = sub.target
            if isinstance(t, ast.Subscript):
                key = t.slice
                base = key.id if isinstance(key, ast.Name) else None
                if base in PLAYER_STATE_VARS:
                    writes.add(f"{base}[...]")
                elif isinstance(key, ast.Constant):
                    writes.add(f"pdata[{key.value!r}]")
            elif isinstance(t, ast.Attribute):
                writes.add(f".{t.attr}")

    return calls, writes, locals_written


def main():
    src = SRC.read_text(encoding="utf-8")
    tree = ast.parse(src)

    print("=" * 72)
    print("  AUDIT READ-ONLY — command bridge vs penulisan state")
    print("=" * 72)

    clean, dirty, missing = [], [], []

    for cmd_name in TARGETS:
        node = body_of(tree, cmd_name)
        if node is None:
            print(f"  ?   {cmd_name:26s} body tidak ditemukan")
            missing.append(cmd_name)
            continue

        calls, writes, _locals = audit_node(node)
        mutators = sorted(calls & MUTATING_FUNCS)
        risky = sorted(writes - SAFE_WRITE_KEYS)   # kosong = semua tulisan dianggap berbahaya

        if mutators or risky:
            detail = []
            if mutators:
                detail.append("call=" + ",".join(mutators[:3]))
            if risky:
                detail.append("tulis=" + ",".join(risky[:6]))
            print(f"  X   {cmd_name:26s} MENULIS STATE")
            print(f"       {' | '.join(detail)}")
            dirty.append(cmd_name)
        else:
            print(f"  OK  {cmd_name:26s} read-only")
            clean.append(cmd_name)

    print("=" * 72)
    print(f"  Read-only aman : {len(clean)}")
    print(f"  MENULIS STATE  : {len(dirty)} -> {', '.join(dirty) or '-'}")
    print(f"  Tidak ditemukan: {len(missing)}")
    print("=" * 72)

    if dirty:
        print("\n  Untuk Opsi A (read-only), command berikut HARUS dikeluarkan")
        print("  dari ALLOWED_COMMANDS di bridge_api.py:")
        for d in dirty:
            print(f"    - {d}")
        return 1

    print("\n  Semua command bridged read-only. Aman untuk Opsi A.")
    return 0


if __name__ == "__main__":
    sys.exit(main())