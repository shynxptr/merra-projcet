/**
 * Lyrics finder powered by LRCLIB (ported from Murphy-Music-Radio, 100% free, no API key needed).
 */
const LRCLIB_API = "https://lrclib.net/api";
const lyricsCache = new Map<string, { value: LyricsResult | null; expiresAt: number }>();

export interface LyricsResult {
  title: string;
  artist: string;
  lyrics: string;
  source: string;
}

export function cleanTrackTitle(title = "", artist = ""): { title: string; artist: string } {
  let value = String(title)
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ")
    .replace(/\b(official|music|lyric|lyrics|audio|video|visualizer|hd|4k|mv|remastered)\b/gi, " ")
    .replace(/\s(ft|feat)\.?\s.*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
  let guessedArtist = String(artist || "")
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim();
  const dash = value.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dash) {
    guessedArtist = dash[1]!.trim();
    value = dash[2]!.trim();
  }
  return { title: value || String(title).trim(), artist: guessedArtist };
}

async function queryLrclib(params: Record<string, string>): Promise<any[] | null> {
  const url = `${LRCLIB_API}/search?${new URLSearchParams(params)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "ProjectMerra/1.0 (Discord Music Engine)" },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
  return (await res.json()) as any[];
}

export async function findSongLyrics(
  rawTitle: string,
  rawArtist?: string,
  durationSec?: number
): Promise<LyricsResult | null> {
  const { title, artist } = cleanTrackTitle(rawTitle, rawArtist);
  if (!title) return null;
  const key = `${title}|${artist}`.toLowerCase();
  const cached = lyricsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  let results = artist ? await queryLrclib({ track_name: title, artist_name: artist }).catch(() => null) : null;
  if (!results?.length) {
    results = await queryLrclib({ q: [artist, title].filter(Boolean).join(" ") }).catch(() => null);
  }
  const candidates = (results || []).filter((r) => r?.plainLyrics && !r.instrumental);
  if (!candidates.length) {
    lyricsCache.set(key, { value: null, expiresAt: Date.now() + 3600_000 });
    return null;
  }
  const best = durationSec
    ? candidates.reduce((a, b) =>
        Math.abs((b.duration || 0) - durationSec) < Math.abs((a.duration || 0) - durationSec) ? b : a
      )
    : candidates[0];

  const out: LyricsResult = {
    title: best.trackName || title,
    artist: best.artistName || artist || "Unknown",
    lyrics: String(best.plainLyrics).trim(),
    source: "LRCLIB",
  };
  lyricsCache.set(key, { value: out, expiresAt: Date.now() + 6 * 3600_000 });
  return out;
}
