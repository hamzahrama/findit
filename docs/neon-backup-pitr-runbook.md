# Neon PostgreSQL Backup dan PITR Runbook

Status: dokumentasi saja. Neon project production belum diakses atau dikonfigurasi.

## Fakta dan batasan

- Neon menyediakan restore/recovery sesuai plan dan konfigurasi branch/history yang tersedia.
- Status retention, PITR window, backup policy, dan plan production belum diverifikasi dari project FindIt.
- Jangan menganggap PITR aktif sebelum diverifikasi di Neon Console oleh owner project.
- `DATABASE_URL` production tidak boleh dicetak atau dikirim ke chat.

## Konfigurasi manual Neon

Owner project harus memverifikasi:

1. Project dan branch production yang benar.
2. Retention/history window sesuai RPO.
3. Point-in-time restore tersedia pada plan yang dipakai.
4. Restore dibuat sebagai branch/database target baru, bukan menimpa production.
5. Akses operator memakai least privilege.
6. Audit log dan alert billing/availability aktif.
7. Backup/export tambahan disimpan di lokasi terpisah dan terenkripsi jika kebijakan bisnis memerlukannya.

Simpan bukti konfigurasi di change record tanpa menyimpan secret.

## Rekomendasi target

- RPO: 5 menit atau lebih baik jika kebutuhan bisnis mengharuskan.
- RTO: 60 menit untuk restore database dan verifikasi aplikasi.
- Retention: minimal 7 hari; naikkan sesuai kebutuhan hukum dan bisnis.
- Restore: selalu ke branch/database baru, verifikasi, lalu lakukan cutover terencana.

## Prosedur pemulihan

1. Tetapkan incident owner dan timestamp target recovery.
2. Hentikan write traffic hanya jika diperlukan dan disetujui.
3. Pilih timestamp sebelum insiden.
4. Buat restored branch/database baru di Neon.
5. Verifikasi identity target: project, branch, database name, host, dan timestamp.
6. Jalankan migration status; jangan otomatis menjalankan migration pada hasil restore.
7. Jalankan smoke test read-only dan integrity checks.
8. Minta approval cutover.
9. Ubah deployment secara terencana, bukan dari sesi debug.
10. Simpan waktu mulai, waktu siap, hasil verifikasi, dan keputusan.

## Monitoring backup/recovery

Alert jika restore gagal, retention window mendekati batas, storage/billing bermasalah, atau koneksi production gagal. Neon Console adalah sumber status provider; aplikasi tidak boleh mengklaim PITR aktif tanpa verifikasi tersebut.
