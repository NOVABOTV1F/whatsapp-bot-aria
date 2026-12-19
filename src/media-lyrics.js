const normalize = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Find synchronized lyrics only when LRCLIB returns a title/artist match. */
export async function findSyncedLyrics(metadata, fetchImpl = fetch) {
  const title = String(metadata?.track || metadata?.title || '').trim();
  const artist = String(metadata?.artist || '').trim();
  if (title.length < 2 || /^(unknown|na|n\/a|original sound)$/i.test(title)) return null;
  const url = new URL('https://lrclib.net/api/search');
  url.searchParams.set('track_name', title);
  if (artist) url.searchParams.set('artist_name', artist);
  let response;
  try { response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'AriaWhatsAppBot/1.0' }, signal: AbortSignal.timeout(12000) }); }
  catch { return null; }
  if (!response.ok) return null;
  let results;
  try { results = await response.json(); } catch { return null; }
  if (!Array.isArray(results)) return null;
  const wantedTitle = normalize(title), wantedArtist = normalize(artist);
  const match = results.find(item => item && typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim() &&
    normalize(item.trackName) === wantedTitle && (!wantedArtist || normalize(item.artistName) === wantedArtist));
  return match ? { lyrics: match.syncedLyrics.trim(), title: match.trackName, artist: match.artistName || artist } : null;
}

/** Transcribe a user-supplied audio clip to timestamped LRC using the configured speech API.
 * This is best-effort: unsupported endpoints/keys return null; lyrics are never invented.
 */
export async function transcribeSyncedLyrics(audioBuffer, fetchImpl = fetch) {
  const input = Buffer.from(audioBuffer || []);
  if (!input.length || input.length > 25 * 1024 * 1024) return null;
  const candidates = [];
  const dkey = String(process.env.DKEY_API_KEY || '').trim();
  const openrouter = String(process.env.OPENROUTER_API_KEY || '').trim();
  const base = String(process.env.DKEY_BASE_URL || 'https://dkey.my.id/v1').replace(/\/+$/, '');
  const legacyModel = String(process.env.AUDIO_TRANSCRIPTION_MODEL || '').trim();
  if (dkey) candidates.push({ key: dkey, url: `${base}/audio/transcriptions`, model: String(process.env.DKEY_AUDIO_TRANSCRIPTION_MODEL || legacyModel || 'whisper-1').trim() });
  if (openrouter) candidates.push({ key: openrouter, url: 'https://openrouter.ai/api/v1/audio/transcriptions', model: String(process.env.OPENROUTER_AUDIO_TRANSCRIPTION_MODEL || (/^[\w.-]+\/[\w.-]+$/.test(legacyModel) ? legacyModel : 'openai/whisper-large-v3')).trim() });
  for (const candidate of candidates) {
    try {
      const form = new FormData();
      form.append('file', new Blob([input], { type: 'audio/mpeg' }), 'aria-audio.mp3');
      form.append('model', candidate.model);
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'segment');
      const language = String(process.env.AUDIO_TRANSCRIPTION_LANGUAGE || '').trim();
      if (language) form.append('language', language);
      const response = await fetchImpl(candidate.url, {
        method: 'POST', headers: { Authorization: `Bearer ${candidate.key}` }, body: form,
        signal: AbortSignal.timeout(90000),
      });
      if (!response.ok) continue;
      const data = await response.json();
      const segments = Array.isArray(data?.segments) ? data.segments : [];
      const rows = segments.map(segment => {
        const seconds = Number(segment?.start), text = String(segment?.text || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!Number.isFinite(seconds) || seconds < 0 || !text) return null;
        const minutes = Math.floor(seconds / 60), remainder = seconds - minutes * 60;
        return `[${String(minutes).padStart(2, '0')}:${remainder.toFixed(2).padStart(5, '0')}]${text}`;
      }).filter(Boolean);
      if (rows.length) return { lyrics: rows.join('\n'), title: '', artist: '', source: 'transcription' };
    } catch { /* The next configured provider may support transcription. */ }
  }
  return null;
}
