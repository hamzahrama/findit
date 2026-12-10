# FindIt — Informasi Barang Hilang

FindIt membantu masyarakat melaporkan dan mencari barang hilang maupun
barang temuan. Repository ini berisi frontend Next.js dan API NestJS dalam
satu workspace pnpm.

## Teknologi

- Frontend: Next.js
- Backend: NestJS
- Database: PostgreSQL
- ORM: Prisma
- Package manager: pnpm 12.25.1

## Persiapan lokal

1. Gunakan Node.js 24 (validasi lokal memakai v24.22.1) dan pnpm 12.25.1.
2. Pasang dependency dari root repository:

   ```bash
   pnpm install
   ```

3. Siapkan konfigurasi lokal untuk API di `apps/api/.env` dan frontend di
   `apps/web/.env.local`. Gunakan nama variabel pada `.env.example` sebagai
   referensi. API memerlukan `DATABASE_URL`, `JWT_ACCESS_SECRET`, dan
   `JWT_REFRESH_SECRET`; `WEB_ORIGIN` dan `PORT` mengatur origin frontend dan
   port API. Frontend memakai `NEXT_PUBLIC_API_URL`, biasanya
   `http://localhost:3001/api/v1`.

   Simpan nilai lokal/secret hanya di file environment yang tidak di-commit.
   Jangan arahkan konfigurasi pengembangan ke database produksi.

4. Buat PostgreSQL lokal, lalu terapkan migration ke database lokal tersebut:

   ```bash
   pnpm --filter api exec prisma migrate deploy
   ```

## Menjalankan aplikasi

Jalankan setiap aplikasi di terminal terpisah dari root repository:

```bash
pnpm --filter api start:dev
pnpm --filter web dev
```

Default URL lokal:

- Frontend: http://localhost:3000
- API: http://localhost:3001/api/v1
- Dokumentasi API: http://localhost:3001/api/v1/docs

## Pengujian dan build

```bash
pnpm --filter api test
pnpm --filter api test:e2e
pnpm --filter api lint
pnpm --filter api build

pnpm --filter web test
pnpm --filter web lint
pnpm --filter web build
```

Tes PostgreSQL memerlukan database lokal yang sudah memiliki seluruh migration.
Jangan menandai tes integrasi atau alur database sebagai lolos jika prasyarat
tersebut tidak tersedia.

## Struktur repository

- `apps/web`: aplikasi Next.js
- `apps/api`: API NestJS, Prisma schema, dan migrations
- `packages/shared`: tipe dan konstanta bersama

Lihat [dokumentasi API](./apps/api/README.md) untuk kelompok endpoint dan
autentikasi.
