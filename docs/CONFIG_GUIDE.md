# Panduan Menulis & Import Config JSON (`Sequence`, `Triggers`, `Once`)

Dokumen ini menjelaskan format JSON untuk **Export / Import Config** pada menu **Configuration** (`Sequence`, `Triggers`, `Once`) beserta seluruh **kata kunci (keywords)**, **kondisi**, dan **command** yang didukung oleh aplikasi.

---

## 1. Struktur File JSON (Import & Export)

Saat mengimpor file `.json` melalui tombol **Import JSON**, aplikasi mendukung 3 bentuk:
1. **Bundle object** (format standar hasil **Export All JSON**):
   ```json
   {
     "version": 1,
     "exportedAt": "2026-12-05T16:30:00.000Z",
     "configs": [ ... ]
   }
   ```
2. **Array of configs**: `[ { ... }, { ... } ]`
3. **Single config object**: `{ "category": "sequence", "name": "...", ... }`

### Field Umum pada Setiap Config
| Field | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `id` | `string` | Opsional | ID unik config (jika kosong akan dibuat otomatis saat import). |
| `category` | `"sequence" \| "triggers" \| "manual"` | Ya* | Kategori config (`"manual"` = **Once**). *Jika kosong, mengikuti kategori panel tempat kamu mengklik Import. |
| `name` | `string` | Ya | Nama profil config. Jika nama & kategori sudah ada, config lama akan diperbarui (overwrite). |
| `steps` | `SequenceStep[]` | Khusus `sequence` | Daftar langkah berurutan. |
| `triggers` | `TriggerRule[]` | Khusus `triggers` | Daftar rule kondisi -> aksi. |
| `commands` | `string[]` | Khusus `manual` | Daftar command 1-shot (**Once**). |

---

## 2. Format per Kategori

### A. `sequence` (Langkah Berurutan)
```json
{
  "version": 1,
  "configs": [
    {
      "category": "sequence",
      "name": "Auto Trade Librarian",
      "steps": [
        {
          "id": "step-1",
          "command": "#goto 100 64 -200 sprint=true",
          "delayMs": 1000,
          "enabled": true
        },
        {
          "id": "step-2",
          "command": "#trade villager trades=minecraft:paper->minecraft:emerald qty=16 villager=librarian missing=skip max_pay=24 on_exceed=next_villager",
          "delayMs": 1500,
          "enabled": true
        },
        {
          "id": "step-3",
          "command": "/home base",
          "delayMs": 500,
          "enabled": true
        }
      ]
    }
  ]
}
```
- `command`: perintah bot (`#...`), slash command server (`/...`), atau teks chat biasa.
- `delayMs`: jeda (milidetik) setelah step selesai sebelum lanjut ke step berikutnya.
- `enabled`: `true` untuk dijalankan, `false` untuk dilewati.

---

### B. `triggers` (Kondisi Otomatis -> Banyak Aksi)
```json
{
  "version": 1,
  "configs": [
    {
      "category": "triggers",
      "name": "Auto Sell & Restock",
      "triggers": [
        {
          "id": "trg-1",
          "name": "Sell saat Diamond > 64",
          "conditionType": "inventory_gt",
          "conditionValue": "minecraft:diamond>64",
          "actionCommand": "/sell all",
          "actions": [
            { "command": "/sell all", "delayMs": 500 },
            { "command": "/ah sell 1000", "delayMs": 500 }
          ],
          "enabled": true
        }
      ]
    }
  ]
}
```

#### Daftar `conditionType` & Format `conditionValue`
| `conditionType` | Fungsi | Format `conditionValue` |
|---|---|---|
| `"inventory_has"` | Aktif jika bot memiliki minimal 1 item target | ID item Minecraft, contoh: `"minecraft:diamond"` |
| `"inventory_gt"` | Aktif jika jumlah item **lebih dari (`>`)** batas | `"<item_id>><jumlah>"`, contoh: `"minecraft:diamond>64"` |
| `"inventory_full"` | Aktif jika tidak ada slot kosong di inventory | `""` (kosong) |
| `"chat_contains"` | Aktif jika pesan chat mengandung kata kunci (case-insensitive) | Kata kunci teks, contoh: `"tpa"` atau `"sold"` |
| `"health_lt"` | Kondisi HP di bawah angka tertentu *(tersedia di tipe/UI)* | Angka HP, contoh: `"5"` |
| `"disconnected"` | Kondisi saat bot disconnect *(tersedia di tipe/UI)* | `""` (kosong) |

> **Catatan multi-action:** Jika `actions` diisi, seluruh langkah di `actions` dijalankan berurutan sesuai `delayMs` masing-masing. `actionCommand` tetap diisi dengan command pertama sebagai ringkasan.

---

### C. `manual` (`Once` / 1-Shot Interrupt)
```json
{
  "version": 1,
  "configs": [
    {
      "category": "manual",
      "name": "Emergency Return",
      "commands": [
        "#stop",
        "/spawn"
      ]
    }
  ]
}
```
- Di **Active Session**, `Once` dapat ditumpuk, dijalankan sekali lalu otomatis terhapus.
- Jika dipicu saat `Sequence` atau `Triggers` sedang berjalan, `Once` menunggu langkah kecil yang sedang aktif selesai, mengeksekusi `commands`, lalu melanjutkan langkah berikutnya (di mode **Sync All Online**, semua bot sinkron di barrier sebelum dan sesudah `Once`).

---

## 3. Kata Kunci Command (`#...` & Slash Command)

### A. Command yang Dieksekusi Langsung oleh Backend Rust Bot
Command berikut ditangani langsung oleh Azalea di backend (`src-tauri/src/bot/commands.rs` & `trade.rs`):

1. **Pathfinder (`#goto`)**
   ```text
   #goto <x> <y> <z> [sprint=true|false] [mining=true|false]
   ```
   - `<x> <y> <z>`: koordinat tujuan (boleh bulat atau desimal, contoh: `#goto 120 64 -45` atau `#goto 10.5 64 -20.2`).
   - `mining=false` (atau `allow_mining=false`): melarang bot menambang blok saat mencari jalan (default `true`).
   - `sprint=true`: flag opsional dari Action Builder.

2. **Hentikan Pathfinder (`#stop`)**
   ```text
   #stop
   ```
   - Menghentikan pathfinding yang sedang berjalan.

3. **Villager Trade Otomatis (`#trade villager`)**
   ```text
   #trade villager [trades=<in>-><out>,...] [slot=<n>] [qty=<n>] [villager=<profesi>] [missing=skip|require] [max_pay=<n>] [on_exceed=next_villager|stop] [wait=true|false]
   ```
   - `trades=...`: daftar pasangan item, dipisah koma, contoh: `trades=minecraft:paper->minecraft:emerald,minecraft:book->minecraft:emerald` (prefix `minecraft:` opsional).
   - `slot=<n>`: indeks slot offer jika tidak memakai `trades=` (default `0`).
   - `qty=<n>`: jumlah eksekusi trade per offer yang cocok (default `1`).
   - `villager=<profesi>`: filter profesi villager target:
     `nearest` (semua), `librarian`, `farmer`, `fletcher`, `armorer`, `toolsmith`, `weaponsmith`, `cleric`, `cartographer`, `butcher`, `leatherworker`, `mason`, `shepherd`, `fisherman`, `wandering_trader`.
   - `missing=skip|require`: `skip` melewati trade yang tidak ada di villager; `require` mensyaratkan semua pasangan `trades=` tersedia.
   - `max_pay=<n>`: batas maksimal harga `input` (`base_cost_a + special_price_diff`).
   - `on_exceed=next_villager|stop`: jika `next_villager`, bot otomatis lanjut mengecek villager terdekat berikutnya jika offer tidak cocok atau terlalu mahal.
   - *(Setiap offer asli yang dibuka dari villager di server otomatis dipelajari dan disimpan ke SQLite `villager_trades`.)*

---

### B. Command Lainnya / Server Chat
- **Slash command server** (contoh: `/spawn`, `/home base`, `/sell all`, `/ah sell 1000`, `/trade Player ...`): langsung dikirim ke chat server oleh `client.chat(...)`.
- **Action Builder template lain** (`#interact`, `#mine`, `#drop`, `#use`, `#look`, `#wait`, `#shop`): saat ini dihasilkan sebagai string command oleh UI Builder; selain `#goto`, `#stop`, dan `#trade villager`, command `#...` lainnya masih diteruskan sebagai pesan chat jika belum ada handler khusus di backend.
