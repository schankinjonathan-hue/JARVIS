import React, { useState, useEffect } from 'react';
import {
  Play,
  Pause,
  ExternalLink,
  Search,
  ListMusic,
  TrendingUp,
  Sparkles,
  Disc,
  Headphones,
} from 'lucide-react';
import {
  MusicTrack,
  MusicPlaylist,
  searchYouTubeMusic,
  getUserPlaylists,
  getPlaylistTracks,
  getTrendingMusic,
} from '../services/youtubeMusic';

interface Props {
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  onPlayTrack: (track: MusicTrack) => void;
  onTogglePlayPause: () => void;
  isLoggedIn: boolean;
  onLoginRequest: () => void;
}

export const YouTubeMusicHub: React.FC<Props> = ({
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlayPause,
  isLoggedIn,
  onLoginRequest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MusicTrack[]>([]);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<MusicPlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<MusicTrack[]>([]);
  const [trendingTracks, setTrendingTracks] = useState<MusicTrack[]>([]);

  const [activeSubTab, setActiveSubTab] = useState<'search' | 'playlists' | 'trending'>('search');
  const [isLoadingSearch, setIsLoadingSearch] = useState(false);
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState(false);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stark Curated Presets
  const curatedPresets = [
    { title: 'AC/DC - Back in Black', query: 'AC/DC Back in Black official audio', genre: 'Rock' },
    { title: 'Iron Man OST (Ramin Djawadi)', query: 'Iron Man Original Soundtrack Ramin Djawadi', genre: 'Soundtrack' },
    { title: 'J.A.R.V.I.S. Coding Focus (Synthwave)', query: 'synthwave cyberpunk focus coding mix', genre: 'Focus' },
    { title: 'Lofi Hip Hop Beats', query: 'lofi hip hop radio beats to relax study to', genre: 'Chill' },
    { title: 'Hans Zimmer - Time / Inception', query: 'Hans Zimmer Time official', genre: 'Epic' },
  ];

  // Initial load
  useEffect(() => {
    loadTrending();
    if (isLoggedIn) {
      loadPlaylists();
    }
  }, [isLoggedIn]);

  const handleSearch = async (queryToSearch?: string) => {
    const q = queryToSearch !== undefined ? queryToSearch : searchQuery;
    if (!q.trim()) return;

    setIsLoadingSearch(true);
    setErrorMessage(null);
    setActiveSubTab('search');

    try {
      const results = await searchYouTubeMusic(q, 12);
      setSearchResults(results);
      if (results.length === 0) {
        setErrorMessage('Keine Musiktitel für diese Suchanfrage gefunden.');
      }
    } catch (err: any) {
      console.error('Search music error:', err);
      setErrorMessage(err.message || 'Fehler bei der Musiksuche über YouTube API.');
    } finally {
      setIsLoadingSearch(false);
    }
  };

  const loadPlaylists = async () => {
    if (!isLoggedIn) return;
    setIsLoadingPlaylists(true);
    try {
      const list = await getUserPlaylists(12);
      setPlaylists(list);
    } catch (err: any) {
      console.warn('Playlists fetch warning:', err);
    } finally {
      setIsLoadingPlaylists(false);
    }
  };

  const loadTrending = async () => {
    try {
      const trending = await getTrendingMusic(8);
      setTrendingTracks(trending);
    } catch (err: any) {
      console.warn('Trending fetch warning:', err);
    }
  };

  const handleSelectPlaylist = async (pl: MusicPlaylist) => {
    setSelectedPlaylist(pl);
    setIsLoadingTracks(true);
    try {
      const tracks = await getPlaylistTracks(pl.id, 20);
      setPlaylistTracks(tracks);
    } catch (err: any) {
      console.error('Playlist tracks error:', err);
    } finally {
      setIsLoadingTracks(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner & Control HUD */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-red-950/60 via-slate-950 to-slate-950 border border-red-500/40 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-red-600/20 border border-red-500/50 text-red-400 shrink-0">
            <Disc className={`w-5 h-5 ${isPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '3s' }} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold tracking-wider uppercase text-red-400">
                YOUTUBE MUSIC AUDIO-MATRIX
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-red-950 border border-red-500/40 text-red-200">
                {isLoggedIn ? 'KONTO VERBUNDEN' : 'DIREKTSUCHE AKTIV'}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white mt-0.5">
              J.A.R.V.I.S. Audiowiedergabe & Medienkontrolle
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://music.youtube.com"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-red-500/50 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-red-400" />
            <span>music.youtube.com</span>
          </a>
        </div>
      </div>

      {/* Main Player & Visualizer Stage if a track is active */}
      {currentTrack && (
        <div className="p-4 rounded-2xl bg-slate-950/90 border border-red-500/50 shadow-[0_0_24px_rgba(239,68,68,0.18)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            {/* Embedded YouTube Iframe Player */}
            <div className="lg:col-span-5 aspect-video max-h-48 rounded-xl overflow-hidden border border-slate-800 bg-black relative group shadow-lg">
              <iframe
                id="jarvis-yt-player"
                title={currentTrack.title}
                src={`https://www.youtube.com/embed/${currentTrack.id}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(
                  window.location.origin
                )}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full"
              />
            </div>

            {/* Track Info & Holo Status */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-red-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  AKTUELLE WIEDERGABE (J.A.R.V.I.S. AUDIO)
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="w-1 h-3 bg-red-500 animate-pulse" />
                  <span className="w-1 h-5 bg-red-400 animate-pulse delay-75" />
                  <span className="w-1 h-2 bg-red-500 animate-pulse delay-150" />
                  <span className="w-1 h-6 bg-red-400 animate-pulse delay-100" />
                  <span className="w-1 h-4 bg-red-500 animate-pulse delay-200" />
                </div>
              </div>

              <div>
                <h3 className="text-lg font-bold text-white line-clamp-2">{currentTrack.title}</h3>
                <p className="text-sm text-red-300 font-medium mt-0.5">{currentTrack.artist}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
                <button
                  onClick={onTogglePlayPause}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white font-bold text-xs flex items-center gap-2 shadow-[0_0_15px_rgba(239,68,68,0.4)] transition cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-white" />
                      <span>Pausieren</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-white" />
                      <span>Fortsetzen</span>
                    </>
                  )}
                </button>

                <a
                  href={currentTrack.musicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-red-500 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-2 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-red-400" />
                  <span>In YouTube Music öffnen</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Stark Presets */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-red-400" />
          <span>STARK ENTERTAINMENT & FOCUS PRESETS:</span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {curatedPresets.map((preset, idx) => (
            <button
              key={idx}
              onClick={() => {
                setSearchQuery(preset.query);
                handleSearch(preset.query);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-red-950/40 border border-slate-800 hover:border-red-500/50 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <Headphones className="w-3 h-3 text-red-400" />
              <span>{preset.title}</span>
              <span className="text-[10px] text-slate-500 font-mono">({preset.genre})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sub Tabs: Search / Playlists / Trending */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSubTab('search')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeSubTab === 'search'
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Suche & Ergebnisse</span>
          </button>

          <button
            onClick={() => {
              setActiveSubTab('playlists');
              if (playlists.length === 0) loadPlaylists();
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeSubTab === 'playlists'
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Meine Playlists ({playlists.length})</span>
          </button>

          <button
            onClick={() => {
              setActiveSubTab('trending');
              if (trendingTracks.length === 0) loadTrending();
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeSubTab === 'trending'
                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Beliebte Musik</span>
          </button>
        </div>
      </div>

      {/* Search Input Box */}
      {activeSubTab === 'search' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Songtitel, Künstler, Soundtrack oder Album suchen..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 focus:border-red-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={isLoadingSearch || !searchQuery.trim()}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-[0_0_15px_rgba(239,68,68,0.3)]"
            >
              {isLoadingSearch ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>Suchen</span>
            </button>
          </form>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-xs text-red-300">
              {errorMessage}
            </div>
          )}

          {/* Results Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {searchResults.map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  className={`p-3 rounded-2xl bg-slate-950/70 border transition flex flex-col justify-between gap-3 group hover:border-red-500/60 ${
                    isCurrent
                      ? 'border-red-500/80 shadow-[0_0_15px_rgba(239,68,68,0.25)]'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900">
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <button
                      onClick={() => onPlayTrack(track)}
                      className="absolute inset-0 bg-black/40 group-hover:bg-black/60 flex items-center justify-center transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-red-600 group-hover:bg-red-500 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </div>
                    </button>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-white line-clamp-1 group-hover:text-red-300 transition">
                      {track.title}
                    </h4>
                    <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{track.artist}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-900 text-xs">
                    <button
                      onClick={() => onPlayTrack(track)}
                      className="text-[11px] font-semibold text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-red-400" />
                      <span>{isCurrent && isPlaying ? 'Läuft' : 'Abspielen'}</span>
                    </button>

                    <a
                      href={track.musicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-slate-500 hover:text-slate-300 flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>YT Music</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Playlists View */}
      {activeSubTab === 'playlists' && (
        <div className="space-y-4">
          {isLoadingPlaylists && (
            <div className="p-8 text-center text-xs text-slate-400">
              <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              Playlists werden von Ihrem Google-Konto geladen...
            </div>
          )}

          {!isLoadingPlaylists && playlists.length === 0 && (
            <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs space-y-2.5">
              <ListMusic className="w-7 h-7 text-slate-600 mx-auto" />
              {!isLoggedIn ? (
                <>
                  <p>Für Ihre persönlichen YouTube Music Playlists verbinden Sie bitte Ihr Google-Konto.</p>
                  <button
                    type="button"
                    onClick={onLoginRequest}
                    className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-xs transition cursor-pointer"
                  >
                    Mit Google verbinden
                  </button>
                </>
              ) : (
                <>
                  <p>Keine YouTube Music Playlists in Ihrem Google-Konto gefunden.</p>
                  <p className="text-slate-500">
                    Erstellen Sie Playlists auf YouTube Music oder nutzen Sie die Suchfunktion.
                  </p>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {playlists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => handleSelectPlaylist(pl)}
                className={`p-3.5 rounded-2xl bg-slate-950/70 border cursor-pointer transition hover:border-red-500/60 ${
                  selectedPlaylist?.id === pl.id ? 'border-red-500 bg-red-950/20' : 'border-slate-800'
                }`}
              >
                <div className="aspect-video rounded-xl overflow-hidden bg-slate-900 mb-2">
                  {pl.thumbnailUrl ? (
                    <img src={pl.thumbnailUrl} alt={pl.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-700">
                      <ListMusic className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <h4 className="text-xs font-bold text-white line-clamp-1">{pl.title}</h4>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                  <span>{pl.itemCount} Titel</span>
                  <a
                    href={pl.musicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-red-400 hover:text-red-300 flex items-center gap-0.5"
                  >
                    <span>Öffnen</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* Display tracks of selected playlist */}
          {selectedPlaylist && (
            <div className="p-5 rounded-2xl bg-slate-950/80 border border-red-500/30 space-y-3 mt-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Titel in: {selectedPlaylist.title}
                  </h3>
                  <p className="text-xs text-slate-400">{selectedPlaylist.itemCount} Titel insgesamt</p>
                </div>
                <button
                  onClick={() => setSelectedPlaylist(null)}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded bg-slate-900 border border-slate-700"
                >
                  Schließen
                </button>
              </div>

              {isLoadingTracks && (
                <div className="py-6 text-center text-xs text-slate-400">
                  Lade Playlist-Titel...
                </div>
              )}

              <div className="divide-y divide-slate-800">
                {playlistTracks.map((trk) => (
                  <div
                    key={trk.id}
                    className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-900/40 px-2 rounded-xl transition"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={trk.thumbnailUrl}
                        alt={trk.title}
                        className="w-10 h-7 rounded object-cover"
                      />
                      <div>
                        <h5 className="text-xs font-medium text-white line-clamp-1">{trk.title}</h5>
                        <p className="text-[10px] text-slate-400">{trk.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onPlayTrack(trk)}
                        className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600 text-red-200 hover:text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Trending Music */}
      {activeSubTab === 'trending' && (
        trendingTracks.length === 0 && !isLoggedIn ? (
          <div className="p-6 text-center rounded-2xl bg-slate-950/40 border border-slate-800 text-slate-400 text-xs space-y-2.5">
            <TrendingUp className="w-7 h-7 text-slate-600 mx-auto" />
            <p>Für personalisierte Music-Trends verbinden Sie bitte Ihr Google-Konto oder nutzen Sie die Direktsuche.</p>
            <button
              type="button"
              onClick={onLoginRequest}
              className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-xs transition cursor-pointer"
            >
              Mit Google verbinden
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {trendingTracks.map((track) => (
              <div
                key={track.id}
                className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-red-500/60 transition flex flex-col justify-between gap-2.5 group"
              >
                <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900">
                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                  <button
                    onClick={() => onPlayTrack(track)}
                    className="absolute inset-0 bg-black/40 group-hover:bg-black/60 flex items-center justify-center transition cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-full bg-red-600 group-hover:bg-red-500 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition">
                      <Play className="w-4 h-4 fill-white ml-0.5" />
                    </div>
                  </button>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-white line-clamp-1">{track.title}</h4>
                  <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{track.artist}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-900 text-xs">
                  <button
                    onClick={() => onPlayTrack(track)}
                    className="text-[11px] font-semibold text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-red-400" />
                    <span>Abspielen</span>
                  </button>

                  <a
                    href={track.musicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-slate-500 hover:text-slate-300 flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>YT Music</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};
