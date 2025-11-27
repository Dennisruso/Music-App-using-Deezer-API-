// Basic UI references
const playButton = document.getElementById('play-button');
const prevButton = document.getElementById('prev-button');
const progressTrack = document.querySelector('.progress-track');
const progressBar = document.getElementById('progress-bar');
const nextButton = document.getElementById('next-button');
const topTracksContainer = document.getElementById('top-tracks-container');
const songTitleEl = document.getElementById('song-title');
const artistNameEl = document.getElementById('artist-name');
const currentSongCover = document.getElementById('current-song-cover');
const searchInput = document.getElementById('search-input');

let isPlaying = false;
let audio = null; // optional audio preview player

// Play/pause is handled by the playlist-aware togglePlayPause() below

// Progress bar click functionality (visual only)
progressTrack.addEventListener('click', function(e) {
  const rect = progressTrack.getBoundingClientRect();
  const percent = ((e.clientX - rect.left) / rect.width) * 100;
  progressBar.style.width = percent + '%';
});

// Next button placeholder
// placeholder removed; next button is wired later to playlist-aware nextTrack()

// Helper: JSONP request to Deezer (avoids CORS by using JSONP)
function deezerJSONP(query) {
  return new Promise((resolve, reject) => {
    const cbName = 'dzcb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    const script = document.createElement('script');
    const url = 'https://api.deezer.com/search?q=' + encodeURIComponent(query) + '&output=jsonp&callback=' + cbName;

    window[cbName] = function(response) {
      resolve(response);
      // cleanup
      try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
      script.remove();
    };

    script.onerror = function(err) {
      try { delete window[cbName]; } catch (e) { window[cbName] = undefined; }
      script.remove();
      reject(new Error('Network error loading Deezer JSONP'));
    };

    script.src = url;
    document.body.appendChild(script);
  });
}

// Render track list into #top-tracks-container
function renderTracks(tracks) {
  topTracksContainer.innerHTML = '';
  if (!tracks || tracks.length === 0) {
    topTracksContainer.innerHTML = '<p style="color:var(--muted,#9aa)">No results</p>';
    playlist = [];
    currentIndex = -1;
    return;
  }

  // Use the search results as the active playlist so "next" works
  playlist = tracks.slice();
  currentIndex = -1;

  tracks.forEach((track, idx) => {
    const id = 'dz-' + track.id + '-' + idx;
    const item = document.createElement('div');
    item.className = 'track-item';
    item.id = id;

    const coverContainer = document.createElement('div');
    coverContainer.className = 'track-cover-container';

    const glow = document.createElement('div');
    glow.className = 'track-glow';

    const cover = document.createElement('div');
    cover.className = 'track-cover';
    if (track.album && track.album.cover_medium) {
      cover.style.backgroundImage = 'url("' + track.album.cover_medium + '")';
      cover.style.backgroundSize = 'cover';
      cover.style.backgroundPosition = 'center';
    }

    coverContainer.appendChild(glow);
    coverContainer.appendChild(cover);

    const info = document.createElement('div');
    info.className = 'track-info';

    const title = document.createElement('p');
    title.className = 'track-title';
    title.id = id + '-title';
    title.textContent = track.title;

    const artist = document.createElement('p');
    artist.className = 'track-artist';
    artist.id = id + '-artist';
    artist.textContent = track.artist && track.artist.name ? track.artist.name : '';

    info.appendChild(title);
    info.appendChild(artist);

    item.appendChild(coverContainer);
    item.appendChild(info);

    // click handler: set currentIndex and play via playlist functions
    item.addEventListener('click', function() {
      currentIndex = idx;
      playCurrent();
    });

    topTracksContainer.appendChild(item);
  });
}

// Debounce helper
function debounce(fn, wait) {
  let t = null;
  return function(...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

// Search and render using Deezer JSONP
async function searchDeezer(query) {
  if (!query || query.trim().length === 0) return;
  try {
    const resp = await deezerJSONP(query);
    if (resp && resp.data) {
      renderTracks(resp.data);
    } else {
      renderTracks([]);
    }
  } catch (err) {
    console.error('Deezer search error', err);
    topTracksContainer.innerHTML = '<p style="color:var(--muted,#9aa)">Search failed</p>';
  }
}

// Wire search input with debounce
const debouncedSearch = debounce(function(e) {
  const q = e.target.value.trim();
  if (q.length === 0) return;
  searchDeezer(q);
}, 400);

searchInput.addEventListener('input', debouncedSearch);

// Optional: initial popular query to populate the list
searchDeezer('top hits');

// ------------------------------
// Playlist from array + controls
// ------------------------------

let playlist = [];
let currentIndex = -1;

function updateCurrentDisplay(index) {
  const track = playlist[index];
  if (!track) return;
  songTitleEl.textContent = track.title || '';
  artistNameEl.textContent = (track.artist && track.artist.name) ? track.artist.name : (track.artistName || '');
  if (track.album && (track.album.cover_big || track.album.cover_medium)) {
    const cover = track.album.cover_big || track.album.cover_medium;
    currentSongCover.style.backgroundImage = 'url("' + cover + '")';
    currentSongCover.style.backgroundSize = 'cover';
    currentSongCover.style.backgroundPosition = 'center';
  } else if (track.cover) {
    currentSongCover.style.backgroundImage = 'url("' + track.cover + '")';
    currentSongCover.style.backgroundSize = 'cover';
    currentSongCover.style.backgroundPosition = 'center';
  } else {
    currentSongCover.style.backgroundImage = '';
  }
}

function playCurrent() {
  if (!playlist || playlist.length === 0) return;
  if (currentIndex < 0) currentIndex = 0;
  const track = playlist[currentIndex];
  if (!track) return;

  // stop previous audio
  if (audio) {
    audio.pause();
    audio = null;
  }

  if (track.preview) {
    audio = new Audio(track.preview);
    audio.play().then(() => {
      isPlaying = true;
      playButton.classList.add('playing');
    }).catch(() => {
      isPlaying = false;
      playButton.classList.remove('playing');
    });

    audio.ontimeupdate = function() {
      if (!audio.duration || isNaN(audio.duration)) return;
      const pct = (audio.currentTime / audio.duration) * 100;
      progressBar.style.width = pct + '%';
    };

    audio.onended = function() {
      isPlaying = false;
      playButton.classList.remove('playing');
      progressBar.style.width = '0%';
      // auto-advance to next track
      nextTrack();
    };
  } else {
    // No preview available
    isPlaying = false;
    playButton.classList.remove('playing');
    progressBar.style.width = '0%';
  }

  updateCurrentDisplay(currentIndex);
}

function togglePlayPause() {
  if (!audio) {
    // if no audio loaded, start current
    playCurrent();
    return;
  }
  if (isPlaying) {
    audio.pause();
    isPlaying = false;
    playButton.classList.remove('playing');
  } else {
    audio.play().then(() => {
      isPlaying = true;
      playButton.classList.add('playing');
    }).catch(() => {
      isPlaying = false;
      playButton.classList.remove('playing');
    });
  }
}

function nextTrack() {
  if (!playlist || playlist.length === 0) return;
  currentIndex = (currentIndex + 1) % playlist.length;
  playCurrent();
}

function prevTrack() {
  if (!playlist || playlist.length === 0) return;
  currentIndex = (currentIndex - 1 + playlist.length) % playlist.length;
  playCurrent();
}

// wire play button to playlist-aware toggle
playButton.removeEventListener && playButton.removeEventListener('click', null);
playButton.addEventListener('click', function() {
  togglePlayPause();
});

// wire next button
nextButton.removeEventListener && nextButton.removeEventListener('click', null);
nextButton.addEventListener('click', function() {
  nextTrack();
});

// wire previous button
if (prevButton) {
  prevButton.removeEventListener && prevButton.removeEventListener('click', null);
  prevButton.addEventListener('click', function() {
    prevTrack();
  });
}

// Render playlist (array) into UI
function renderPlaylist(arr) {
  topTracksContainer.innerHTML = '';
  arr.forEach((track, idx) => {
    const id = 'pl-' + idx;
    const item = document.createElement('div');
    item.className = 'track-item';
    item.id = id;

    const coverContainer = document.createElement('div');
    coverContainer.className = 'track-cover-container';

    const glow = document.createElement('div');
    glow.className = 'track-glow';

    const cover = document.createElement('div');
    cover.className = 'track-cover';
    const coverUrl = (track.album && (track.album.cover_medium || track.album.cover_big)) || track.cover || track.cover_medium || '';
    if (coverUrl) {
      cover.style.backgroundImage = 'url("' + coverUrl + '")';
      cover.style.backgroundSize = 'cover';
      cover.style.backgroundPosition = 'center';
    }

    coverContainer.appendChild(glow);
    coverContainer.appendChild(cover);

    const info = document.createElement('div');
    info.className = 'track-info';

    const title = document.createElement('p');
    title.className = 'track-title';
    title.id = id + '-title';
    title.textContent = track.title || track.name || '';

    const artist = document.createElement('p');
    artist.className = 'track-artist';
    artist.id = id + '-artist';
    artist.textContent = (track.artist && track.artist.name) ? track.artist.name : (track.artistName || '');

    info.appendChild(title);
    info.appendChild(artist);

    item.appendChild(coverContainer);
    item.appendChild(info);

    item.addEventListener('click', function() {
      currentIndex = idx;
      playCurrent();
    });

    topTracksContainer.appendChild(item);
  });
}

// Public loader: accepts an array of song objects and populates the playlist
function loadSongsFromArray(songs) {
  if (!Array.isArray(songs)) return;
  // Normalize minimal shape
  playlist = songs.map((s, i) => ({
    id: s.id || 'local-' + i,
    title: s.title || s.name || '',
    artist: (typeof s.artist === 'string') ? { name: s.artist } : (s.artist || { name: s.artistName || '' }),
    album: s.album || { cover_medium: s.cover || s.cover_medium || '', cover_big: s.cover_big || s.cover || '' },
    preview: s.preview || s.previewUrl || s.preview_url || ''
  }));

  currentIndex = 0;
  renderPlaylist(playlist);
  updateCurrentDisplay(currentIndex);
}

// expose loader for testing from console
window.loadSongsFromArray = loadSongsFromArray;
