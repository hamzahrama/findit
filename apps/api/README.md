# FindIt API

API FindIt dibangun dengan NestJS. Semua endpoint REST menggunakan prefix
`/api/v1`; dokumentasi OpenAPI tersedia di `/api/v1/docs` ketika server berjalan.

## Konfigurasi lokal

Jalankan API dari workspace dengan:

```bash
pnpm --filter api start:dev
```

API membaca konfigurasi dari `apps/api/.env`. Variabel yang diperlukan:

- `DATABASE_URL`: koneksi ke PostgreSQL lokal
- `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET`: kunci JWT lokal
- `WEB_ORIGIN`: origin frontend yang diizinkan oleh CORS (default
  `http://localhost:3000`)
- `PORT`: port HTTP API (default `3001`)

Gunakan secret khusus pengembangan dan jangan commit file environment.

Untuk database lokal yang baru dibuat, terapkan migrations dengan:

```bash
pnpm --filter api exec prisma migrate deploy
```

Periksa bahwa `DATABASE_URL` menunjuk ke database lokal sebelum menjalankan
perintah migration. Migration tidak dijalankan sebagai bagian dari build.

## Kelompok endpoint

Semua detail request, response, dan skema tersedia di Swagger UI. Kelompok
endpoint utama:

- `/auth`: registrasi, login, refresh, dan logout
- `/reports`: laporan publik, pencarian, dan laporan milik pengguna
- `/claims`: pengajuan dan keputusan klaim
- `/claims/:claimId/messages`: riwayat pesan REST
- `/claims/:claimId/handover`: status dan konfirmasi serah terima
- `/notifications`: daftar dan status baca notifikasi
- `/matches`: rekomendasi laporan cocok
- `/dashboard`: ringkasan akun pengguna
- `/admin`: moderasi laporan dan audit untuk admin
- `/health`: pemeriksaan kesehatan API

Endpoint privat memerlukan autentikasi JWT. Hak akses pemilik, anggota klaim,
dan admin ditegakkan oleh API; jangan mengandalkan pembatasan di frontend.

## Chat realtime

Chat memakai Socket.IO di origin API. Hubungkan client ke origin yang sama
dengan REST API (default `http://localhost:3001`) dan kirim access JWT melalui
`auth: { token }` saat handshake.

- Kirim `claim:join` dengan `{ "claimId": "<uuid>" }` untuk meminta bergabung
  ke room klaim. Server hanya menerima anggota klaim dan pemilik laporan.
- Kirim `message:send` dengan `{ "claimId": "<uuid>", "content": "..." }`
  setelah bergabung. Isi pesan harus 1–2000 karakter.
- Pesan yang berhasil disimpan Prisma dikirim kepada room sebagai
  `message:new`.
- Jika koneksi terputus, gunakan REST
  `/api/v1/claims/:claimId/messages` untuk mengambil dan menyinkronkan riwayat.

Socket.IO notifikasi tersedia pada namespace `/notifications`. Namespace
memvalidasi access JWT saat handshake, menentukan room dari identitas JWT, dan
mengirim event `notification:new`. Client tidak dapat memilih room penerima.

## Pengujian

```bash
pnpm --filter api test
pnpm --filter api test:e2e
pnpm --filter api lint
pnpm --filter api build
```

Tes unit tidak memerlukan PostgreSQL. Tes integrasi PostgreSQL dan tes yang
membangun `AppModule` memerlukan `DATABASE_URL` lokal serta schema hasil seluruh
migration. E2E secara sengaja tidak memakai `DATABASE_URL` dari `.env`: set
`TEST_DATABASE_URL` ke database PostgreSQL lokal khusus bernama `findit_test`
atau `findit_testing` sebelum menjalankan `pnpm --filter api test:e2e`.
Preflight menolak host selain localhost, URL dengan query/fragment, dan
database dengan nama lain; URL tersebut ditetapkan sebagai `DATABASE_URL`
sebelum test mengimpor dotenv.
Preflight tidak dapat mendeteksi port-forward atau proxy lokal ke database
remote. Pastikan endpoint localhost benar-benar mengarah ke PostgreSQL test
lokal dan tidak memakai tunnel.

Terapkan migrations hanya ke database test lokal yang sama sebelum tes:

```bash
DATABASE_URL="$TEST_DATABASE_URL" pnpm --filter api exec prisma migrate deploy
```

Jangan gunakan URL produksi atau database yang berisi data pengguna untuk tes.
E2E tidak menghapus database, tetapi test integrasi membuat dan membersihkan
fixture miliknya sendiri.
