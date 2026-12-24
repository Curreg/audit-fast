# Panduan singkat Bahasa Indonesia

Dokumentasi utama ada di [README.md](../README.md) (English + 中文).

## Pasang

1. Buka **Plugins → Add plugin** di DeepSeek Harness Desktop.
2. Ketik **`@curreg/dsh-audit-fast`** persis, termasuk `@` di depan. `curreg/dsh-audit-fast` tanpa `@` bukan nama paket yang valid dan akan ditolak sebagai `invalid-spec`. Jangan pakai URL GitHub mentah.
3. Tunggu sampai kartu plugin **Audit Fast preset** versi `0.1.2` terpasang dan aktif. Klik **Refresh** bila tampilan belum berubah.
4. Buka **New Session**, lalu pilih preset **Audit Fast**. Instalasi tidak mengubah preset default profil; sesi yang sudah mulai tidak bisa pindah preset.

## Pakai

Contoh prompt:

```text
Audit workspace ini secara read-only. Mulai dari README.md dan package.json.
Laporkan masalah keamanan, keandalan, dan packaging dengan bukti file:line.
Jangan ubah file apa pun.
```

`rust-fs`, `memory`, dan `graphify` bersifat opsional. Tanpa MCP itu pun preset tetap memakai tool bawaan DSH. Ini hanya untuk Windows dan DSH `0.4.x`.

## Batasan penting

Read-only di sini adalah instruksi prompt, bukan sandbox. Guard memblokir Computer use, background job, timeout tidak valid, dan `pwsh` berikutnya setelah satu kegagalan sampai user turn berikutnya. Allowlist perintah read-only direncanakan untuk versi berikutnya.

## Jika gagal

- `invalid-spec` / package tidak ditemukan: pastikan ada `@` di depan.
- Ditolak di macOS/Linux: memang hanya untuk Windows.
- Ditolak karena versi DSH: build ini menargetkan DSH `0.4.x`; DSH `0.5.x` perlu rilis yang sudah dites ulang.
- Preset tidak muncul: **Refresh** halaman Plugins lalu buat **New Session**.
