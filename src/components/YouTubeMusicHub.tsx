import React, { useState, useEffect } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  Plus,
  ExternalLink,
  Search,
  ListMusic,
  TrendingUp,
  Sparkles,
  Disc,
  Headphones,
  Trash2,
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
  queue?: MusicTrack[];
  onAddToQueue?: (track: MusicTrack) => void;
  onPlayNext?: () => void;
  onRemoveFromQueue?: (id: string) => void;
  isLoggedIn: boolean;
  onLoginRequest: () => void;
}

export const YouTubeMusicHub: React.FC<Props> = ({
  currentTrack,
  isPlaying,
  onPlayTrack,
  onTogglePlayPause,
  queue = [],
  onAddToQueue,
  onPlayNext,
  onRemoveFromQueue,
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

  const curatedPresets = [
    { title: 'AC/DC - Back in Black', query: 'AC/DC Back in Black official audio', genre: 'Rock' },
    { title: 'Iron Man OST (Ramin Djawadi)', query: 'Iron Man Original Soundtrack Ramin Djawadi', genre: 'Soundtrack' },
    { title: 'Coding Focus (Synthwave)', query: 'synthwave cyberpunk focus coding mix', genre: 'Focus' },
    { title: 'Lofi Hip Hop Beats', query: 'lofi hip hop radio beats to relax study to', genre: 'Chill' },
    { title: 'Hans Zimmer - Time', query: 'Hans Zimmer Time official', genre: 'Epic' },
  ];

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
      <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-400 shrink-0">
            <Disc className={`w-5 h-5 ${isPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '4s' }} />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="text-rose-300 font-semibold">YouTube Music</span>
              <span aria-hidden="true">·</span>
              <span>{isLoggedIn ? 'Konto verbunden' : 'Direktsuche aktiv'}</span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white mt-0.5">
              Audiowiedergabe & Warteschlange
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://music.youtube.com"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-rose-500/50 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-rose-400" />
            <span>music.youtube.com</span>
          </a>
        </div>
      </div>

      {/* Main Player & Queue Stage if a track is active */}
      {currentTrack && (
        <div className="p-4 rounded-2xl bg-slate-950/90 border border-rose-500/40 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 aspect-video max-h-48 rounded-xl overflow-hidden border border-slate-800 bg-black shadow-lg">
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

            <div className="lg:col-span-7 space-y-3">
              <span className="text-xs font-mono text-rose-300 block">
                {isPlaying ? 'Aktive Wiedergabe' : 'Pausiert'}
              </span>

              <div>
                <h3 className="text-lg font-bold text-white line-clamp-2">{currentTrack.title}</h3>
                <p className="text-sm text-rose-300 font-medium mt-0.5">{currentTrack.artist}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={onTogglePlayPause}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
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

                {onPlayNext && queue.length > 0 && (
                  <button
                    type="button"
                    onClick={onPlayNext}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <SkipForward className="w-3.5 h-3.5 text-rose-400" />
                    <span>Nächster Titel ({queue.length})</span>
                  </button>
                )}

                <a
                  href={currentTrack.musicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-rose-500 text-slate-200 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-rose-400" />
                  <span>In YouTube Music öffnen</span>
                </a>
              </div>
            </div>
          </div>

          {queue.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <span className="text-xs font-semibold text-slate-300 block tabular-nums">
                Warteschlange ({queue.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {queue.map((qTrack, idx) => (
                  <div
                    key={`${qTrack.id}-${idx}`}
                    className="px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(qTrack)}
                      className="min-w-0 flex-1 text-left cursor-pointer hover:text-rose-300 transition"
                    >
                      <span className="font-medium text-white truncate block">{qTrack.title}</span>
                      <span className="text-[11px] text-slate-400 truncate block">{qTrack.artist}</span>
                    </button>
                    {onRemoveFromQueue && (
                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(qTrack.id)}
                        className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                        title="Aus Warteschlange entfernen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Presets */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-rose-400" />
          <span>Schnellauswahl & Fokus-Mixes:</span>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {curatedPresets.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setSearchQuery(preset.query);
                handleSearch(preset.query);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-rose-950/40 border border-slate-800 hover:border-rose-500/50 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Headphones className="w-3 h-3 text-rose-400" />
              <span>{preset.title}</span>
              <span className="text-[10px] text-slate-500 font-mono">({preset.genre})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Sub Tabs: Search / Playlists / Trending */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 overflow-x-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('search')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'search'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Suche & Ergebnisse</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab('playlists');
              if (playlists.length === 0) loadPlaylists();
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
              activeSubTab === 'playlists'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Meine Playlists ({playlists.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSubTab('trending');
              if (trendingTracks.length === 0) loadTrending();
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeSubTab === 'trending'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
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
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 focus:border-rose-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={isLoadingSearch || !searchQuery.trim()}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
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
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">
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
                  className={`p-3 rounded-2xl bg-slate-950/70 border transition flex flex-col justify-between gap-3 group hover:border-rose-500/60 ${
                    isCurrent
                      ? 'border-rose-500/80 shadow-[0_0_15px_rgba(239,68,68,0.2)]'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900">
                    <img
                      src={track.thumbnailUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      className="absolute inset-0 bg-black/40 group-hover:bg-black/60 flex items-center justify-center transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-full bg-rose-600 group-hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition">
                        <Play className="w-5 h-5 fill-white ml-0.5" />
                      </div>
                    </button>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-white line-clamp-1 group-hover:text-rose-300 transition">
                      {track.title}
                    </h4>
                    <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">{track.artist}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-900 text-xs gap-2">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track)}
                      className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-rose-400" />
                      <span>{isCurrent && isPlaying ? 'Läuft' : 'Abspielen'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {onAddToQueue && (
                        <button
                          type="button"
                          onClick={() => onAddToQueue(track)}
                          className="text-[11px] text-slate-400 hover:text-white flex items-center gap-0.5 cursor-pointer"
                          title="Zur Warteschlange hinzufügen"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Queue</span>
                        </button>
                      )}
                      <a
                        href={track.musicUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-slate-500 hover:text-slate-300 flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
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
              <div className="w-6 h-6 border-2 border-rose-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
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
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition cursor-pointer"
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
                className={`p-3.5 rounded-2xl bg-slate-950/70 border cursor-pointer transition hover:border-rose-500/60 ${
                  selectedPlaylist?.id === pl.id ? 'border-rose-500 bg-rose-950/20' : 'border-slate-800'
                }`}
              >
                <div className="aspect-video rounded-xl overflow-hidden bg-slate-900 mb-2">
                  {pl.thumbnailUrl ? (
                    <img
                      src={pl.thumbnailUrl}
                      alt={pl.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-700">
                      <ListMusic className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <h4 className="text-xs font-bold text-white line-clamp-1">{pl.title}</h4>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1 tabular-nums">
                  <span>{pl.itemCount} Titel</span>
                  <a
                    href={pl.musicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-0.5"
                  >
                    <span>Öffnen</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {selectedPlaylist && (
            <div className="p-5 rounded-2xl bg-slate-950/80 border border-rose-500/30 space-y-3 mt-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Titel in: {selectedPlaylist.title}
                  </h3>
                  <p className="text-xs text-slate-400 tabular-nums">{selectedPlaylist.itemCount} Titel insgesamt</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlaylist(null)}
                  className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded bg-slate-900 border border-slate-700 cursor-pointer"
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
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={trk.thumbnailUrl}
                        alt={trk.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-7 rounded object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <h5 className="text-xs font-medium text-white line-clamp-1">{trk.title}</h5>
                        <p className="text-[10px] text-slate-400 truncate">{trk.artist}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onAddToQueue && (
                        <button
                          type="button"
                          onClick={() => onAddToQueue(trk)}
                          className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs cursor-pointer"
                          title="In Warteschlange"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onPlayTrack(trk)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600/30 hover:bg-rose-600 text-rose-200 hover:text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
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
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition cursor-pointer"
            >
              Mit Google verbinden
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {trendingTracks.map((track) => (
              <div
                key={track.id}
                className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-rose-500/60 transition flex flex-col justify-between gap-2.5 group"
              >
                <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900">
                  <img
                    src={track.thumbnailUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="absolute inset-0 bg-black/40 group-hover:bg-black/60 flex items-center justify-center transition cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-full bg-rose-600 group-hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition">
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
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-rose-400" />
                    <span>Abspielen</span>
                  </button>

                  {onAddToQueue && (
                    <button
                      type="button"
                      onClick={() => onAddToQueue(track)}
                      className="text-[11px] text-slate-400 hover:text-white flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Queue</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};
