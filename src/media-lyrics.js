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
