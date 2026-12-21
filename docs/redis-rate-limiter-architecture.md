# Shared Rate Limiter Architecture

Status: desain saja. Redis dependency dan service belum ditambahkan.

## Masalah

`AuthRateLimitGuard` saat ini menyimpan counter dalam process-local `Map`; multi-instance API tidak berbagi counter.

## Desain Redis

Key:

`findit:ratelimit:{endpoint}:{client-ip}:{window-start}`

Atomic operation harus memakai Redis `INCR` dan `EXPIRE` dalam satu atomic transaction/script. Expiry hanya dipasang ketika key baru dibuat. Limit tetap:

- login: 10/menit/IP
- refresh: 30/menit/IP
- register: 5/menit/IP

Redis key tidak boleh berisi password, token, cookie, atau payload pribadi.

## Failure policy

- Auth endpoint: fail closed setelah timeout singkat; return 503 atau 429 sesuai policy yang disetujui. Jangan diam-diam membuka proteksi.
- Endpoint non-auth: policy terpisah boleh fail open hanya jika disetujui dan diobservasi.
- Redis timeout/error wajib structured log tanpa credential dan metric counter.
- Tidak memakai fallback process-local pada production karena kembali membuka bypass antar-instance.
- Health/readiness harus menandai dependency unavailable sesuai criticality.

## Pilihan implementasi

1. Managed Redis: shared counter, HA, tetapi menambah biaya dan konfigurasi.
2. Provider Redis-compatible: sama-sama perlu validasi latency, TLS, eviction, dan SLA.
3. PostgreSQL counter: tidak direkomendasikan untuk hot auth path.
4. In-memory: hanya development/single-instance.

Approval diperlukan sebelum menambah package Redis atau layanan eksternal. Setelah approval, tambahkan focused atomicity/failure tests dan load test multi-instance.
