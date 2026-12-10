# FindIt — Informasi Barang Hilang

Platform untuk membantu masyarakat melaporkan, mencari, dan menemukan
barang hilang maupun barang temuan.

## Tech Stack

- Frontend: Next.js
- Backend: NestJS
- Language: TypeScript
- Package Manager: pnpm
- Database: PostgreSQL
- ORM: Prisma

## Project Structure

- apps/web: Next.js frontend
- apps/api: NestJS backend
- packages/shared: Shared types and constants
- docs: Project documentation

## Development

Install dependencies:

```bash
pnpm install
```

Run frontend and backend in separate terminals.

Frontend:

```bash
cd apps/web
pnpm dev
```

Backend:

```bash
cd apps/api
pnpm start:dev
```

## Serah terima barang

Persetujuan klaim membuat proses serah terima berstatus `PENDING`.
Pemilik laporan dan pengklaim dapat melihat status melalui
`GET /api/v1/claims/:claimId/handover`, lalu memberi konfirmasi masing-masing:

- `PATCH /api/v1/claims/:claimId/handover/owner-confirmation`
- `PATCH /api/v1/claims/:claimId/handover/claimant-confirmation`

Identitas pihak ditentukan dari JWT. Laporan baru menjadi `RESOLVED` setelah
kedua pihak mengonfirmasi dalam transaksi yang sama dengan pembaruan status
serah terima. Pembaruan dikirim sebagai notifikasi kepada kedua pihak.

## Dashboard pengguna

`GET /api/v1/dashboard/me` mengembalikan statistik laporan, klaim yang
diajukan, barang yang selesai diserahterimakan, dan aktivitas terbaru untuk
akun pada JWT aktif. Endpoint ini memerlukan autentikasi.

## Local URLs

- Frontend: http://localhost:3000
- Backend: http://localhost:3001