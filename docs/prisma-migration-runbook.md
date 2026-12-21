# Prisma Migration Runbook

## Pre-deployment

1. Pastikan branch dan commit release benar.
2. Review migration SQL; jangan ubah migration yang pernah diterapkan.
3. Pastikan `DATABASE_URL` menunjuk target yang disetujui. Jangan mencetak nilainya.
4. Pastikan backup/PITR provider sudah diverifikasi.
5. Jalankan build, lint, unit, dan E2E pada database test terpisah.
6. Perkirakan lock time, row count, dan dampak index/constraint.

## Status dan penerapan

```bash
pnpm --dir apps/api exec prisma migrate status
pnpm --dir apps/api exec prisma migrate deploy
```

Jalankan hanya pada database yang sudah diverifikasi. `migrate deploy` tidak membuat migration baru dan tidak mengubah histori migration.

## Setelah deploy

```bash
pnpm --dir apps/api exec prisma migrate status
pnpm --dir apps/api build
pnpm --dir apps/api lint
pnpm --dir apps/api test
```

Verifikasi health/readiness, login, report read/write, dan query kritis.

## Migration gagal

- Jangan menghapus row `_prisma_migrations`.
- Simpan error dan migration name tanpa secret.
- Periksa apakah migration sedang berjalan atau partial.
- Ikuti prosedur Prisma untuk failed migration dan provider recovery.
- Jangan menjalankan SQL rollback spekulatif.
- Restore ke target terpisah untuk investigasi jika data terdampak.

## Rollback aman

Prisma migration bukan mekanisme rollback otomatis. Gunakan forward fix. Untuk perubahan tidak kompatibel, gunakan expand-and-contract:

1. Tambah kolom/table nullable atau kompatibel.
2. Deploy kode yang menulis format lama dan baru.
3. Backfill bertahap dan verifikasi.
4. Pindahkan pembacaan ke format baru.
5. Hapus format lama pada migration terpisah setelah masa observasi.
