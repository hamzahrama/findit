export function getReportEmptyState(hasFilters: boolean) {
  if (hasFilters) {
    return {
      title: 'Tidak ada laporan yang cocok',
      description:
        'Coba ubah kata kunci, lokasi, tanggal, atau filter jenis dan status.',
    };
  }

  return {
    title: 'Belum ada laporan',
    description:
      'Belum ada laporan yang dipublikasikan. Anda bisa membagikan informasi barang yang hilang atau ditemukan.',
  };
}
