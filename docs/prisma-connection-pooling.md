# Prisma PostgreSQL Connection Pooling

## Kondisi saat ini

`PrismaService` memakai `@prisma/adapter-pg` dan `PrismaPg` dengan `DATABASE_URL`. Pool limit production belum diverifikasi atau dikonfigurasi eksplisit.

## Perhitungan kapasitas

`total application connections = API instances × pool max per instance`

Sisakan kapasitas untuk migrations, admin, monitoring, provider overhead, dan koneksi failover. Jangan set pool max sama dengan `max_connections` PostgreSQL.

Contoh perencanaan, bukan konfigurasi production:

- PostgreSQL budget aplikasi: 40 koneksi.
- 4 API instances.
- Pool max: 8 per instance.
- Total aplikasi: 32.
- Reserve: 8.

Neon compute size, proxy/pooler, dan batas koneksi aktual harus diverifikasi di Neon Console sebelum memilih angka.

## Manual production checklist

- Tentukan instance maksimum autoscaling.
- Dapatkan batas koneksi Neon sesuai compute/plan.
- Pilih pool max sehingga total tetap di bawah budget.
- Pertimbangkan pooled connection endpoint Neon bila workload memerlukannya.
- Load-test sebelum scale-out.
- Pantau connection saturation, query latency, timeout, dan pool wait.

Belum ada perubahan production. Pool limit belum diklaim aktif.
