# 🏗️ ARSIPITEKTUR BRIDGE — Opsi A (Read-Only Mirror)

## Keputusan

**Discord = satu-satunya sumber data (single source of truth).**
Bot WhatsApp **hanya membaca** lewat bridge. Tidak ada write balik ke WA.

## Kenapa bukan bi-directional sync?

Draft awal mengusulkan sync dua arah + account linking OTP. Itu **ditolak**
karena data kedua sistem tidak kompatibel:

| Konsep | Discord (Zenith) | WhatsApp (GMAROKEZ) |
|---|---|---|
| Mata uang | `coins` 🪙 + `bank` | `coins` (20 minigame) |
| Rank | `hr` (Hunter Rank, 1-999+) | `rank` (God Eater, 1-7) |
| EXP | `hr_exp` | `exp` (beda skala) |
| Inventory | `["Potion","Rathian Webbing"]` | `{matId: qty}` (God Eater) |
| Bank | Ada (`bank`) | **Tidak ada** |
| Badge/Title | `titles[]` + `active_title` | `badges[]` |

Kalau disinkronkan dua arah:
- User earn 1000 koin di WA → sync ke DC → earn lagi di DC → sync balik
  → **koin dobel tanpa batas**.
- Skema `rank` 1-7 vs `hr` 1-999 → **data kacau**.

Sync read-only menutup semua risiko itu di akar: **tidak ada write, tidak
mungkin ada duplikasi.**

## Command yang tersedia (10, read-only)

| Alias WA | Command Discord | Keterangan |
|---|---|---|
| `.dc-profile` | `zenith_profile` | Kartu citizen ZGSX |
| `.dc-inventory` | `inventory` | Tas & resource |
| `.dc-bank` | `bank` | Dompet vs bank |
| `.dc-shop` | `shop` | Katalog toko |
| `.dc-recipes` | `recipes` | Resep warung |
| `.dc-ach` | `achievements` | Gallery achievement |
| `.dc-lb` | `leaderboard` | Leaderboard hunter |
| `.dc-title` | `title` | Title yang dimiliki |
| `.dc-monster` | `monster` | Ensiklopedia monster |
| `.dc-cmd` | `cmd` | Menu lengkap GMARBINI |
| `.dc-help` | — (lokal) | Bantuan + status koneksi |

Shortcut: `dcz` = `dc-cmd`, `dcg` = `dc-help`

## Command yang SENGAJA tidak diekspos (3)

| Alias | Command Discord | Alasan dikeluarkan |
|---|---|---|
| `dc-quest` | `quest_board` | `claim_completed_quests()` memberi **+koin** tiap board dibuka |
| `dc-hunt` | `hunt` | `persist_zenith_state()` + `record_progress()` — combat & reward |
| `dc-roll` | `roll_gacha` | Menulis `pdata["coins"]` + persist (gacha harian) |

Ketiganya **tetap bisa dipakai di Discord**. Hanya tidak lewat WA, supaya
tidak ada cara player mengubah progres dari dua platform sekaligus.

Bot membalas pesan jelas kalau command itu dipanggil:
> `dc-quest mengubah data pemain (koin/progress), jadi tidak bisa lewat
> WhatsApp. Mainkan di Discord saja supaya aman dari data dobel.`

## Command yang DIBLOKIR total (17)

`minesweeper`, `billiard`, `quiz` (memanggil `bot.wait_for` → hang 20 detik),
`sysadmin`, `puja`, `setoran`, `doapencipta`, `puja_auto` (butuh
`CREATOR_USER_ID`), `build_super_server`, `send_rules`, `send_roles`,
`setup_roles_and_locks` (butuh permission admin), `give`, `rob`, `duel`,
`partner`, `party` (butuh objek Member Discord).

## Jaring pengaman (3 lapis)

1. **`audit_readonly.py`** — parse AST `zenith_features.py`, mendeteksi
   setiap fungsi command yang memanggil mutator atau menulis `pdata[...]`.
   Exit code 1 = policy dilanggar. Jalankan sebelum commit.

2. **`assert_read_only_policy()`** — dipanggil saat `bridge_api` diimpor.
   Crash bot **saat startup** kalau ada command yang bocor ke whitelist
   maupun blacklist. Tidak bisa diabaikan diam-diam.

3. **Unit test** — `bridge_test.py` & `test-bridge.js` memverifikasi
   `ALLOWED ∩ WRITE = ∅` dan `ALLOWED ∩ BLOCKED = ∅` di kedua sisi.

## Mapping ID

Nomor WA dipetakan ke ID 16 digit: `9_000_000_000_000_000 + nomor`.
Discord snowflake 17-19 digit → **tidak mungkin bentrok**.
Reversible via `bridge_id_to_wa_number()` untuk debugging.

## Kalau suatu hari butuh sync ke WA

Jangan memakai model "last write wins". Yang aman: **event log**.
Discord mencatat event (`coins_earned`, `item_bought`) dengan ID unik;
WA mem-*replay* log itu untuk memperbarui tampilan. Dengan begitu:
- Idempoten (event ID sama diabaikan)
- Tidak ada write balik ke Discord
- Konflik mustahil karena urutan event determined

Butuh desain ulang menyeluruh — hubungi sebelummencoba.

---

## Test Suite

```bash
python bridge_test.py     # 132 test
python smoke_test.py      # 29 test — end-to-end
python tunnel_test.py     # 42 test — tunnel & sync .env
python audit_readonly.py  # policy gate (exit 1 = gagal)

npm run test:bridge       # 65 test
npm run check:len
node scripts/test-owner.js
```