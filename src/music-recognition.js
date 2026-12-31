/** Optional AudD music fingerprinting. Disabled unless the owner explicitly enables paid recognition. */
export async function recognizeMusic(audioBuffer, fetchImpl = fetch) {
  if (String(process.env.GTMP3_MUSIC_RECOGNITION || '').trim().toLowerCase() !== 'paid') return null;
  const token = String(process.env.AUDD_API_TOKEN || '').trim(), audio = Buffer.from(audioBuffer || []);
  if (!token || !audio.length || audio.length > 8 * 1024 * 1024) return null;
  try {
    const form = new FormData();
    form.append('api_token', token);
    form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'aria-gtmp3-sample.mp3');
    const response = await fetchImpl('https://api.audd.io/', {
      method: 'POST', body: form, signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => null), result = data?.result;
    if (data?.status !== 'success' || !result || !String(result.title || '').trim() || !String(result.artist || '').trim()) return null;
    return {
      title: String(result.title).trim().slice(0, 120),
      artist: String(result.artist).trim().slice(0, 120),
      album: String(result.album || '').trim().slice(0, 120),
      source: 'AudD',
    };
  } catch {
    // Recognition is an optional enrichment; retain platform/file metadata on any failure.
    return null;
  }
}
