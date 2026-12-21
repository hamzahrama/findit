# Restore Drill Runbook

Status: belum dijalankan. Tidak ada backup production yang diakses atau diklaim valid.

## Prasyarat

- Backup/export test yang valid dan tidak berisi secret.
- Target PostgreSQL baru, terpisah, dan identitasnya diketahui.
- Tidak memakai database development utama atau production.
- Connection string target disediakan melalui environment lokal, tidak dicetak.
- Waktu mulai/selesai dicatat.

## Prosedur aman

1. Buat target database baru melalui provider/local PostgreSQL.
2. Verifikasi host, port, database name, dan target identity.
3. Restore backup ke target baru.
4. Periksa migration history dan schema.
5. Jalankan integrity checks: foreign keys, required tables, dan sample row counts.
6. Set `DATABASE_URL` hanya pada proses drill.
7. Jalankan API health/readiness dan smoke tests read-only.
8. Ukur restore duration dan waktu sampai aplikasi siap.
9. Hapus target drill hanya setelah bukti dicatat dan dengan approval eksplisit.

## Kriteria lulus

- Restore selesai tanpa error.
- Schema sesuai migration terakhir yang diharapkan.
- Tidak ada orphan migration state.
- Integrity checks lulus.
- API dapat membaca data pada target baru.

Restore drill tidak boleh disebut berhasil jika backup atau target belum benar-benar digunakan dan diverifikasi.
