import { getAccessToken } from './auth';

export interface MusicTrack {
  id: string; // YouTube Video ID
  title: string;
  artist: string;
  thumbnailUrl: string;
  duration?: string;
  channelTitle: string;
  publishedAt?: string;
  musicUrl: string;
  youtubeUrl: string;
}

export interface MusicPlaylist {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  itemCount: number;
  musicUrl: string;
}

export const SNOWMAN_DEFAULT_TRACK: MusicTrack = {
  id: 'gset79KMmt0',
  title: 'Sia - Snowman (Hauptteil / Chorus)',
  artist: 'Sia',
  channelTitle: 'Sia',
  thumbnailUrl: 'https://img.youtube.com/vi/gset79KMmt0/hqdefault.jpg',
  musicUrl: 'https://music.youtube.com/watch?v=gset79KMmt0',
  youtubeUrl: 'https://www.youtube.com/watch?v=gset79KMmt0',
};

const decodeHtmlEntities = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
};

/**
 * Search tracks on YouTube Music using resilient server search resolver with YouTube Data API fallback
 */
export const searchYouTubeMusic = async (
  query: string,
  maxResults = 12
): Promise<MusicTrack[]> => {
  // 1. Primary: Query through our resilient backend YouTube search endpoint
  try {
    const res = await fetch('/api/music/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, maxResults }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.tracks && Array.isArray(data.tracks) && data.tracks.length > 0) {
        return data.tracks;
      }
    }
  } catch (backendErr) {
    console.warn('Backend music search error, falling back to direct API:', backendErr);
  }

  // 2. Secondary: If token available and API is active, query Google YouTube Data API v3
  try {
    const token = await getAccessToken();
    if (token) {
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&q=${encodeURIComponent(
        query
      )}&maxResults=${maxResults}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        const items = data.items || [];
        if (items.length > 0) {
          return items.map((item: any) => {
            const videoId = item.id.videoId;
            const title = decodeHtmlEntities(item.snippet.title);
            const channelTitle = decodeHtmlEntities(item.snippet.channelTitle);
            const thumbnails = item.snippet.thumbnails;
            const thumbUrl =
              thumbnails.medium?.url ||
              thumbnails.high?.url ||
              thumbnails.default?.url ||
              `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

            return {
              id: videoId,
              title,
              artist: channelTitle,
              channelTitle,
              thumbnailUrl: thumbUrl,
              musicUrl: `https://music.youtube.com/watch?v=${videoId}`,
              youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
            };
          });
        }
      }
    }
  } catch (apiErr) {
    console.warn('Direct YouTube Data API v3 unavailable:', apiErr);
  }

  // 3. Ultimate Fallback: Return verified AC/DC Back in Black
  return [
    {
      id: 'pAgnJDJN4VA',
      title: 'AC/DC - Back In Black (Official Video)',
      artist: 'AC/DC',
      channelTitle: 'AC/DC',
      thumbnailUrl: 'https://img.youtube.com/vi/pAgnJDJN4VA/hqdefault.jpg',
      musicUrl: 'https://music.youtube.com/watch?v=pAgnJDJN4VA',
      youtubeUrl: 'https://www.youtube.com/watch?v=pAgnJDJN4VA',
    },
  ];
};

/**
 * Fetch the authenticated user's YouTube Music / YouTube Playlists
 */
/**
 * Fetch the authenticated user's YouTube Music / YouTube Playlists
 */
export const getUserPlaylists = async (maxResults = 10): Promise<MusicPlaylist[]> => {
  try {
    const token = await getAccessToken();
    if (!token) return [];

    const url = `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=${maxResults}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      console.warn('YouTube Playlists API unavailable:', res.statusText);
      return [];
    }

    const data = await res.json();
    const items = data.items || [];

    return items.map((item: any) => {
      const playlistId = item.id;
      const title = decodeHtmlEntities(item.snippet.title);
      const description = decodeHtmlEntities(item.snippet.description);
      const thumbnails = item.snippet.thumbnails;
      const thumbUrl =
        thumbnails.medium?.url ||
        thumbnails.high?.url ||
        thumbnails.default?.url ||
        '';

      return {
        id: playlistId,
        title,
        description,
        thumbnailUrl: thumbUrl,
        itemCount: item.contentDetails?.itemCount || 0,
        musicUrl: `https://music.youtube.com/playlist?list=${playlistId}`,
      };
    });
  } catch (err) {
    console.warn('Failed to load user playlists:', err);
    return [];
  }
};

/**
 * Fetch tracks inside a playlist
 */
export const getPlaylistTracks = async (
  playlistId: string,
  maxResults = 15
): Promise<MusicTrack[]> => {
  try {
    const token = await getAccessToken();
    if (!token) return [];

    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${playlistId}&maxResults=${maxResults}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      console.warn('YouTube PlaylistItems API unavailable:', res.statusText);
      return [];
    }

    const data = await res.json();
    const items = data.items || [];

    return items
      .filter((item: any) => item.snippet.resourceId?.videoId)
      .map((item: any) => {
        const videoId = item.snippet.resourceId.videoId;
        const title = decodeHtmlEntities(item.snippet.title);
        const channelTitle = decodeHtmlEntities(
          item.snippet.videoOwnerChannelTitle || item.snippet.channelTitle
        );
        const thumbnails = item.snippet.thumbnails;
        const thumbUrl =
          thumbnails.medium?.url ||
          thumbnails.high?.url ||
          thumbnails.default?.url ||
          `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

        return {
          id: videoId,
          title,
          artist: channelTitle,
          channelTitle,
          thumbnailUrl: thumbUrl,
          musicUrl: `https://music.youtube.com/watch?v=${videoId}`,
          youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        };
      });
  } catch (err) {
    console.warn('Failed to load playlist tracks:', err);
    return [];
  }
};

/**
 * Fetch top trending music videos
 */
export const getTrendingMusic = async (maxResults = 8): Promise<MusicTrack[]> => {
  try {
    const token = await getAccessToken();
    if (token) {
      const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&chart=mostPopular&videoCategoryId=10&maxResults=${maxResults}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        const items = data.items || [];
        if (items.length > 0) {
          return items.map((item: any) => {
            const videoId = item.id;
            const title = decodeHtmlEntities(item.snippet.title);
            const channelTitle = decodeHtmlEntities(item.snippet.channelTitle);
            const thumbnails = item.snippet.thumbnails;
            const thumbUrl =
              thumbnails.medium?.url ||
              thumbnails.high?.url ||
              thumbnails.default?.url ||
              `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

            return {
              id: videoId,
              title,
              artist: channelTitle,
              channelTitle,
              thumbnailUrl: thumbUrl,
              musicUrl: `https://music.youtube.com/watch?v=${videoId}`,
              youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
            };
          });
        }
      }
    }
  } catch (err) {
    console.warn('Direct trending fetch unavailable:', err);
  }

  // Resilient fallback to popular hits via server search resolver
  return searchYouTubeMusic('Top Hits Deutschland', maxResults);
};
