const endpoints = [
  ['YouTube', 'https://www.youtube.com/generate_204'],
  ['TikTok', 'https://www.tiktok.com/'],
  ['Instagram', 'https://www.instagram.com/'],
  ['Facebook', 'https://www.facebook.com/'],
  ['AI Horde', 'https://aihorde.net/api/v2/status/models?type=image'],
];
let failed = false;
for (const [name, url] of endpoints) {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'ARIA media connection diagnostic' } });
    console.log(`TLS OK ${name}: sertifikat HTTPS terverifikasi (HTTP ${response.status}; ini hanya menguji koneksi, bukan izin unduh/login).`);
    await response.body?.cancel().catch(() => {});
  } catch (error) {
    const detail = String(error?.cause?.code || error?.code || error?.message || 'koneksi gagal').replace(/[\r\n\t]+/g, ' ').slice(0, 180);
    console.error(`TLS/NETWORK FAIL ${name}: ${detail}`);
    failed = true;
  }
}
if (failed) {
  console.error('Perbarui sertifikat CA sistem; downloader akan mencoba certifi bawaan yt-dlp sebagai fallback, tetap dengan verifikasi TLS aktif. Jika hanya satu situs gagal, kemungkinan DNS/firewall/server tujuan.');
  process.exitCode = 1;
}
