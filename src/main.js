import './style.css';
import { tracks, albums, bio } from './data.js';
import { initThreeBackground } from './three-bg.js';

// --- State Variables ---
let currentTrackIndex = 0;
let isPlaying = false;
let isShuffle = false;
let isLoop = false;
let isMuted = false;
let shuffledIndices = [];

// --- DOM Elements ---
const audio = document.getElementById('audio-element');
const btnPlayPause = document.getElementById('btn-play-pause');
const playIcon = btnPlayPause.querySelector('.play-icon');
const pauseIcon = btnPlayPause.querySelector('.pause-icon');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnShuffle = document.getElementById('btn-shuffle');
const btnLoop = document.getElementById('btn-loop');
const btnMute = document.getElementById('btn-mute');
const volumeBar = document.getElementById('volume-bar');
const seekBar = document.getElementById('seek-bar');
const currentTimeLabel = document.getElementById('current-time');
const durationTimeLabel = document.getElementById('duration-time');

// Player Meta Elements
const playerTitle = document.getElementById('player-title');
const playerCover = document.getElementById('player-cover-art');
const themeToggle = document.getElementById('theme-toggle');
const themeToggleText = themeToggle.querySelector('.toggle-text');
const playerWindow = document.getElementById('player');
const btnPlayerClose = document.getElementById('btn-player-close');

// Latest Release Widget DOM elements
const latestReleaseAside = document.getElementById('latest-release-aside');
const widgetPlayBtn = document.getElementById('widget-play-btn');
const widgetPlayIcon = widgetPlayBtn ? widgetPlayBtn.querySelector('.widget-play-icon') : null;
const widgetPauseIcon = widgetPlayBtn ? widgetPlayBtn.querySelector('.widget-pause-icon') : null;
const btnWidgetClose = document.getElementById('btn-widget-close');
const btnWidgetToggle = document.getElementById('widget-toggle');

// Floating Widget Elements & Player Meta Elements
const lyricLine = document.getElementById('lyric-line-current');
const socialLinksList = document.getElementById('social-links-list');

// Tab Navigation Elements
const tabs = document.querySelectorAll('.nav-tab');
const panes = document.querySelectorAll('.tab-pane');

// Search Tab Elements
const searchInput = document.getElementById('search-tracks-input');
const searchResultsList = document.getElementById('search-results-list');

// Album Tab Elements
const albumsGrid = document.getElementById('albums-grid');
const albumDetails = document.getElementById('album-details');
const btnAlbumBack = document.getElementById('btn-album-back');
const detailAlbumCover = document.getElementById('detail-album-cover');
const detailAlbumTitle = document.getElementById('detail-album-title');
const detailAlbumType = document.getElementById('detail-album-type');
const detailAlbumYear = document.getElementById('detail-album-year');
const detailAlbumTracks = document.getElementById('detail-album-tracks');

// Visualizer Canvas setup
const visualizer = document.getElementById('visualizer-canvas');
const ctx = visualizer.getContext('2d');
let visualizerAnimationId;
let waveOffset = 0;

// Resize visualizer canvas
function resizeVisualizer() {
  const rect = visualizer.getBoundingClientRect();
  visualizer.width = rect.width * (window.devicePixelRatio || 1);
  visualizer.height = rect.height * (window.devicePixelRatio || 1);
}
window.addEventListener('resize', resizeVisualizer);
resizeVisualizer();

// --- Init 3D Background ---
initThreeBackground();

// --- Initialize App ---
function initApp() {
  initTheme();
  initVolume();
  loadTrack(currentTrackIndex);
  renderSearchList();
  renderAlbums();
  renderProfile();
  renderSocials();
  setupEventListeners();
  drawVisualizer();
  startFadeInSequence();
  
  // Fetch live stats from Spotify on page load
  updateSpotifyStatsLive();
}

// --- State Variables for Dynamic Sync ---
let latestReleaseTitle = 'you/sen';
let latestReleaseId = 'you_sen';

// --- Live Spotify Stats & Releases Fetching with 24-Hour Caching ---
async function updateSpotifyStatsLive() {
  const artistId = '3qOKTfKJFcaShWmz7uPysQ';
  const cacheKey = 'spotify_sync_cache_v3';
  
  // 1. Try to load from localStorage cache first
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      const age = Date.now() - parsed.timestamp;
      if (age < 24 * 60 * 60 * 1000) { // 24 hours
        console.log(`[Spotify Live Sync] Using cached data (Age: ${Math.round(age / 360000) / 10} hours)`);
        applySpotifyData(parsed.data);
        return;
      }
    } catch (err) {
      console.warn('[Spotify Live Sync] Failed to parse cache:', err.message);
    }
  }

  // 2. Fetch live data if cache is missing or expired
  console.log('[Spotify Live Sync] Fetching live artist data from Spotify Embed...');
  try {
    const embedUrl = `https://open.spotify.com/embed/artist/${artistId}`;
    let embedHtml;
    
    // Attempt dual-proxy fetch for the embed page
    try {
      const embedResponse = await fetch(`https://corsproxy.io/?${encodeURIComponent(embedUrl)}`);
      if (!embedResponse.ok) throw new Error('corsproxy.io failed');
      embedHtml = await embedResponse.text();
    } catch (err) {
      console.warn('[Spotify Live Sync] corsproxy.io failed, trying allorigins...', err.message);
      const allOriginsUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(embedUrl)}`;
      const embedResponse = await fetch(allOriginsUrl);
      if (!embedResponse.ok) throw new Error('allorigins failed');
      const json = await embedResponse.json();
      embedHtml = json.contents;
    }
    
    const matchScript = embedHtml.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!matchScript) throw new Error('Next data script not found');
    const artistData = JSON.parse(matchScript[1]);
    const token = artistData.props.pageProps.state.settings.session.accessToken;
    if (!token) throw new Error('Access token not found');

    // Query artist overview Pathfinder GraphQL
    const variables = JSON.stringify({
      uri: `spotify:artist:${artistId}`,
      locale: "en"
    });
    const hash = "433e28d1e949372d3ca3aa6c47975cff428b5dc37b12f5325d9213accadf770a";
    const queryUrl = `https://api-partner.spotify.com/pathfinder/v1/query?operationName=queryArtistOverview&variables=${encodeURIComponent(variables)}&extensions=${encodeURIComponent(JSON.stringify({
      persistedQuery: {
        version: 1,
        sha256Hash: hash
      }
    }))}`;
    
    const proxyQueryUrl = `https://corsproxy.io/?${encodeURIComponent(queryUrl)}`;
    const queryResponse = await fetch(proxyQueryUrl, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json'
      }
    });
    if (!queryResponse.ok) throw new Error('GraphQL query failed');
    const res = await queryResponse.json();
    
    if (res && res.data && res.data.artist && res.data.artist.stats) {
      const stats = res.data.artist.stats;
      const latestRelease = res.data.artist.discography?.latest;
      
      let latestTrackData = null;
      if (latestRelease) {
        const latestId = latestRelease.id;
        const latestName = latestRelease.name;
        const latestYear = latestRelease.date?.year || new Date().getFullYear();
        const latestCover = latestRelease.coverArt?.sources?.[0]?.url || '';

        // Check if this latest release track exists in tracks array (by title or ID)
        const trackExists = tracks.some(t => t.id === latestId || t.title.toLowerCase() === latestName.toLowerCase());
        
        let audioUrl = '';
        let artistsList = '';
        
        if (!trackExists) {
          console.log(`[Spotify Live Sync] New release found: "${latestName}". Fetching album details...`);
          const albumUrl = `https://open.spotify.com/embed/album/${latestId}`;
          try {
            let albumHtml;
            try {
              const albumResponse = await fetch(`https://corsproxy.io/?${encodeURIComponent(albumUrl)}`);
              if (!albumResponse.ok) throw new Error('corsproxy.io failed');
              albumHtml = await albumResponse.text();
            } catch (err) {
              const allOriginsUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(albumUrl)}`;
              const albumResponse = await fetch(allOriginsUrl);
              if (!albumResponse.ok) throw new Error('allorigins failed');
              const json = await albumResponse.json();
              albumHtml = json.contents;
            }
            
            const matchAlbumScript = albumHtml.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
            if (matchAlbumScript) {
              const albumData = JSON.parse(matchAlbumScript[1]);
              const trackList = albumData.props.pageProps.state.data.entity.trackList || [];
              if (trackList.length > 0) {
                const track = trackList[0];
                audioUrl = track.audioPreview?.url || '';
                artistsList = track.subtitle?.replace(/\u00A0/g, ' ').trim() || '';
              }
            }
          } catch (err) {
            console.warn('[Spotify Live Sync] Failed to fetch audio preview for new track:', err.message);
          }
        }

        latestTrackData = {
          id: latestId,
          name: latestName,
          year: latestYear,
          coverUrl: latestCover,
          artists: artistsList || "slmnMORE",
          audioUrl: audioUrl || ""
        };
      }

      const cacheData = {
        followers: stats.followers,
        monthlyListeners: stats.monthlyListeners,
        topCities: stats.topCities,
        latestRelease: latestTrackData
      };

      // Save to cache
      localStorage.setItem(cacheKey, JSON.stringify({
        timestamp: Date.now(),
        data: cacheData
      }));

      // Apply to UI
      applySpotifyData(cacheData);
      console.log('[Spotify Live Sync] Live stats, top cities, and latest release updated successfully!');
    }
  } catch (e) {
    console.warn('[Spotify Live Sync] Failed to fetch live data. Using static/cached fallback.', e.message);
  }
}

function applySpotifyData(data) {
  if (!data) return;

  // 1. Update followers
  const followersEl = document.getElementById('profile-followers-count');
  if (followersEl && data.followers) {
    followersEl.textContent = Number(data.followers).toLocaleString('en-US');
  }

  // 2. Update monthly listeners
  const listenersEl = document.getElementById('profile-listeners-count');
  if (listenersEl && data.monthlyListeners) {
    listenersEl.textContent = Number(data.monthlyListeners).toLocaleString('en-US');
  }

  // 3. Update top cities
  const citiesListEl = document.getElementById('profile-cities-list');
  if (citiesListEl && data.topCities && data.topCities.items) {
    const header = citiesListEl.querySelector('.city-title-label');
    citiesListEl.innerHTML = '';
    if (header) citiesListEl.appendChild(header);

    data.topCities.items.forEach(item => {
      const cityItem = document.createElement('div');
      cityItem.className = 'city-item';

      const cityName = document.createElement('span');
      cityName.className = 'city-name';
      cityName.textContent = `${item.city} (${item.country})`;

      const cityCount = document.createElement('span');
      cityCount.className = 'city-count';
      cityCount.textContent = `${Number(item.numberOfListeners).toLocaleString('en-US')} listeners`;

      cityItem.appendChild(cityName);
      cityItem.appendChild(cityCount);
      citiesListEl.appendChild(cityItem);
    });
  }

  // 4. Update latest release
  if (data.latestRelease && data.latestRelease.name) {
    const lr = data.latestRelease;
    
    // Update global state variables
    latestReleaseId = lr.id;
    latestReleaseTitle = lr.name;

    // Check if the track exists in the tracks array
    let trackIdx = tracks.findIndex(t => t.id === lr.id || t.title.toLowerCase() === lr.name.toLowerCase());
    if (trackIdx === -1) {
      // It's a new song from Spotify! Add it dynamically
      const newTrack = {
        id: lr.id,
        title: lr.name,
        artist: "slmnMORE",
        artists: lr.artists,
        album: "Single",
        year: String(lr.year),
        duration: "0:30",
        isPopular: true,
        coverUrl: lr.coverUrl || "https://image-cdn-fa.spotifycdn.com/image/ab67616d0000b2739e7ee16a120a0926433cc326",
        audioUrl: lr.audioUrl || "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", // fallback
        lyrics: ["[00:00.00] No lyrics available yet."],
        genre: "ALTERNATIVE / HIPHOP-RAP"
      };
      
      // Prepend to tracks
      tracks.unshift(newTrack);
      trackIdx = 0;
      
      // Shift current track index if needed
      if (currentTrackIndex >= 0) {
        currentTrackIndex++;
      }
    }

    // Update Latest Release Widget HTML
    const widgetTitle = document.getElementById('widget-title');
    const widgetCover = document.getElementById('widget-cover');
    const widgetArtists = document.getElementById('widget-artists');
    const widgetYear = document.getElementById('widget-year');

    if (widgetTitle) widgetTitle.textContent = lr.name;
    if (widgetCover) widgetCover.src = lr.coverUrl;
    if (widgetArtists) widgetArtists.textContent = lr.artists;
    if (widgetYear) widgetYear.textContent = String(lr.year);

    // Refresh playlists and lists
    updateWidgetPlayState();
    renderSearchList();
  }
}

// --- Theme Management ---
function initTheme() {
  const playerWindow = document.getElementById('player');
  const widgets = document.querySelectorAll('.widget, .latest-release-widget');
  const layoutContainer = document.getElementById('main-layout-container');
  const themeToggleText = document.getElementById('theme-toggle').querySelector('.toggle-text');
  
  // Read saved theme from localStorage, defaulting to 'light'
  const savedTheme = localStorage.getItem('player-theme') || 'light';
  applyTheme(savedTheme, playerWindow, widgets, layoutContainer, themeToggleText);
}

function applyTheme(theme, player, widgets, layout, toggleText) {
  if (theme === 'light') {
    player.classList.remove('dark-theme');
    player.classList.add('light-theme');
    widgets.forEach(w => w.classList.add('light-theme'));
    layout.classList.add('light-theme-active');
    toggleText.textContent = 'DARK';
  } else {
    player.classList.remove('light-theme');
    player.classList.add('dark-theme');
    widgets.forEach(w => w.classList.remove('light-theme'));
    layout.classList.remove('light-theme-active');
    toggleText.textContent = 'LIGHT';
  }
}

// --- Volume Management from localStorage ---
function initVolume() {
  const savedVolume = localStorage.getItem('player-volume');
  const savedMuted = localStorage.getItem('player-muted');

  if (savedVolume !== null) {
    const vol = parseFloat(savedVolume);
    volumeBar.value = vol * 100;
    audio.volume = vol;
  } else {
    volumeBar.value = 80;
    audio.volume = 0.8;
  }

  if (savedMuted === 'true') {
    isMuted = true;
    audio.muted = true;
  } else {
    isMuted = false;
    audio.muted = false;
  }

  const isCurrentlyMuted = isMuted || audio.volume === 0;
  btnMute.querySelector('.volume-high').style.display = isCurrentlyMuted ? 'none' : 'block';
  btnMute.querySelector('.volume-mute').style.display = isCurrentlyMuted ? 'block' : 'none';
}

// --- Direct Fade-In Sequence (no desktop) ---
function startFadeInSequence() {
  const mainLayout = document.getElementById('main-layout-container');
  const siteTitle = document.getElementById('site-title');
  const socialsEl = document.getElementById('social-links-list');
  const playerWindow = document.getElementById('player');
  const mainContentGrid = document.querySelector('.main-content-grid');
  const siteHeader = document.querySelector('.site-header');

  // Step 1: fade in the layout container
  setTimeout(() => {
    mainLayout.style.opacity = '1';
    mainLayout.style.pointerEvents = 'auto';
  }, 100);

  // Step 2: title fades in
  setTimeout(() => {
    siteTitle && siteTitle.classList.add('show');
  }, 300);

  // Step 4: player slides and opens up (staggered)
  setTimeout(() => {
    if (siteHeader) siteHeader.classList.remove('closed');
    
    setTimeout(() => {
      if (playerWindow) playerWindow.classList.remove('closed');
      if (latestReleaseAside) latestReleaseAside.classList.remove('closed');
      if (mainContentGrid) mainContentGrid.classList.remove('closed');
    }, 150);
  }, 700);
}

// --- Player Core Functions ---
function updateLyricsDisplay() {
  const track = tracks[currentTrackIndex];
  let currentLyricText = '';

  const hasNoLyrics = !track.lyrics || track.lyrics.length === 0 || 
                      (track.lyrics.length === 1 && track.lyrics[0].includes("No lyrics available yet"));

  if (hasNoLyrics) {
    currentLyricText = "No lyrics available yet.";
  } else {
    if (audio.paused) {
      currentLyricText = "Şarkı oynatılması bekleniyor...";
    } else {
      const hasTimestamps = track.lyrics.some(line => line.startsWith('[') && line.includes(']'));
      if (hasTimestamps) {
        for (let i = 0; i < track.lyrics.length; i++) {
          const match = track.lyrics[i].match(/^\[([\d\.:]+)\]\s*(.*)/);
          if (match) {
            const timeStr = match[1];
            const text = match[2];
            let timeInSecs = 0;
            if (timeStr.includes(':')) {
              const parts = timeStr.split(':');
              timeInSecs = parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
            } else {
              timeInSecs = parseFloat(timeStr);
            }
            if (audio.currentTime >= timeInSecs) {
              currentLyricText = text;
            }
          }
        }
      } else {
        const percentage = audio.currentTime / audio.duration || 0;
        const lyricIdx = Math.min(Math.floor(percentage * track.lyrics.length), track.lyrics.length - 1);
        currentLyricText = track.lyrics[lyricIdx];
      }
    }
  }

  if (lyricLine && lyricLine.textContent !== currentLyricText) {
    lyricLine.style.opacity = 0;
    setTimeout(() => {
      lyricLine.textContent = currentLyricText || '...';
      lyricLine.style.opacity = 1;
    }, 200);
  }
}

function updatePlayerUI(index) {
  const track = tracks[index];
  playerTitle.textContent = track.title;
  const playerArtist = document.getElementById('player-artist');
  if (playerArtist) {
    playerArtist.textContent = track.artists || 'slmnMORE';
  }
  
  if (track.coverUrl) {
    playerCover.src = track.coverUrl;
  } else {
    const trackAlbum = albums.find(a => a.tracks.includes(track.id));
    if (trackAlbum) {
      playerCover.src = trackAlbum.coverUrl;
    } else {
      playerCover.src = '/decay_cover.png';
    }
  }
  
  updateLyricsDisplay();
  seekBar.value = 0;
  currentTimeLabel.textContent = '0:00';
  durationTimeLabel.textContent = track.duration;

  updateActiveTrackListHighlight();
  updateWidgetPlayState();
}

function updateWidgetPlayState() {
  if (!widgetPlayBtn) return;
  const latestIdx = tracks.findIndex(t => t.id === latestReleaseId || t.title.toLowerCase() === latestReleaseTitle.toLowerCase());
  if (latestIdx !== -1) {
    const isCurrentLatest = currentTrackIndex === latestIdx;
    if (isCurrentLatest && isPlaying) {
      widgetPlayIcon.style.display = 'none';
      widgetPauseIcon.style.display = 'block';
    } else {
      widgetPlayIcon.style.display = 'block';
      widgetPauseIcon.style.display = 'none';
    }
  }
}

function loadTrack(index, shouldPlay = false) {
  currentTrackIndex = index;
  const track = tracks[currentTrackIndex];
  
  audio.src = track.audioUrl;
  audio.load();

  updatePlayerUI(index);

  if (shouldPlay) {
    playTrack();
  }
}

function playTrack() {
  isPlaying = true;
  audio.play().then(() => {
    playIcon.style.display = 'none';
    pauseIcon.style.display = 'block';
    updateWidgetPlayState();
  }).catch(e => {
    console.log("Autoplay blocked by browser. Click Play to start.", e);
    isPlaying = false;
    updateWidgetPlayState();
  });
}

function pauseTrack() {
  isPlaying = false;
  audio.pause();
  playIcon.style.display = 'block';
  pauseIcon.style.display = 'none';
  updateWidgetPlayState();
}

function togglePlay() {
  if (isPlaying) {
    pauseTrack();
  } else {
    playTrack();
  }
}

let fadeInterval = null;

function transitionToTrack(index, forcePlay = false) {
  if (index === currentTrackIndex) {
    if (isPlaying) {
      pauseTrack();
    } else {
      playTrack();
    }
    return;
  }

  if (fadeInterval) {
    clearInterval(fadeInterval);
    fadeInterval = null;
  }

  const targetVolume = localStorage.getItem('player-volume') !== null 
    ? parseFloat(localStorage.getItem('player-volume')) 
    : 0.8;

  if (isPlaying && !audio.paused) {
    // 1. Update UI instantly so the user gets immediate visual feedback
    currentTrackIndex = index;
    updatePlayerUI(index);

    // 2. Fade out the old audio source
    const steps = 10;
    const stepTime = 20; // 200ms total fade out (extremely fast but smooth)
    let currentVol = audio.volume;
    const volDecrease = currentVol / steps;
    let stepCount = 0;

    fadeInterval = setInterval(() => {
      stepCount++;
      currentVol = Math.max(0, currentVol - volDecrease);
      audio.volume = currentVol;

      if (stepCount >= steps || currentVol <= 0) {
        clearInterval(fadeInterval);
        fadeInterval = null;
        
        // 3. Swap the audio source without updating UI again (already updated)
        audio.src = tracks[index].audioUrl;
        audio.load();
        
        isPlaying = true;
        audio.play().then(() => {
          playIcon.style.display = 'none';
          pauseIcon.style.display = 'block';
          
          audio.volume = 0;
          let fadeInVol = 0;
          const volIncrease = targetVolume / steps;
          let fadeInStep = 0;
          
          fadeInterval = setInterval(() => {
            fadeInStep++;
            fadeInVol = Math.min(targetVolume, fadeInVol + volIncrease);
            audio.volume = fadeInVol;
            
            if (fadeInStep >= steps || fadeInVol >= targetVolume) {
              clearInterval(fadeInterval);
              fadeInterval = null;
              audio.volume = targetVolume;
            }
          }, stepTime);
        }).catch(e => {
          console.log("Play failed during fade transition", e);
          isPlaying = false;
          audio.volume = targetVolume;
        });
      }
    }, stepTime);
  } else {
    loadTrack(index, forcePlay);
    audio.volume = targetVolume;
  }
}

function prevTrack() {
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
  } else {
    let index = currentTrackIndex - 1;
    if (isShuffle) {
      index = getRandomIndex();
    } else if (index < 0) {
      index = tracks.length - 1;
    }
    transitionToTrack(index, isPlaying);
  }
}

function nextTrack() {
  let index = currentTrackIndex + 1;
  if (isShuffle) {
    index = getRandomIndex();
  } else if (index >= tracks.length) {
    index = 0;
  }
  transitionToTrack(index, isPlaying);
}

function getRandomIndex() {
  if (shuffledIndices.length === 0) {
    generateShuffleQueue();
  }
  return shuffledIndices.pop();
}

function generateShuffleQueue() {
  shuffledIndices = Array.from({ length: tracks.length }, (_, i) => i)
    .filter(i => i !== currentTrackIndex);
  
  // Shuffle array using Fisher-Yates
  for (let i = shuffledIndices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledIndices[i], shuffledIndices[j]] = [shuffledIndices[j], shuffledIndices[i]];
  }
}

function toggleShuffle() {
  isShuffle = !isShuffle;
  btnShuffle.classList.toggle('active', isShuffle);
  if (isShuffle) generateShuffleQueue();
}

function toggleLoop() {
  isLoop = !isLoop;
  btnLoop.classList.toggle('active', isLoop);
  audio.loop = isLoop;
}

function toggleMute() {
  isMuted = !isMuted;
  audio.muted = isMuted;
  btnMute.querySelector('.volume-high').style.display = isMuted ? 'none' : 'block';
  btnMute.querySelector('.volume-mute').style.display = isMuted ? 'block' : 'none';
  localStorage.setItem('player-muted', isMuted);
}

// --- Render Helper Functions ---
function renderSearchList(query = '') {
  searchResultsList.innerHTML = '';
  
  let filtered;
  let showRank = false;
  if (query.trim() === '') {
    const popular = tracks.filter(t => t.isPopular);
    const latestTrack = tracks.find(t => t.id === latestReleaseId || t.title.toLowerCase() === latestReleaseTitle.toLowerCase());
    if (latestTrack) {
      const baseFiltered = popular.filter(t => t.id !== latestTrack.id);
      filtered = [{ ...latestTrack, isLatest: true }, ...baseFiltered];
    } else {
      filtered = popular;
    }
    showRank = true;
  } else {
    filtered = tracks.filter(t => 
      t.title.toLowerCase().includes(query.toLowerCase()) || 
      (t.artists && t.artists.toLowerCase().includes(query.toLowerCase()))
    );
  }

  filtered.forEach((track, index) => {
    const idx = tracks.findIndex(t => t.id === track.id);
    const li = document.createElement('li');
    li.className = `track-item ${idx === currentTrackIndex ? 'playing' : ''}`;
    
    const isLatest = track.isLatest || track.id === latestReleaseId || track.title.toLowerCase() === latestReleaseTitle.toLowerCase();
    if (isLatest) {
      li.classList.add('latest-release-item');
    }
    
    li.dataset.id = track.id;
    
    const isRealSpotifyId = /^[a-zA-Z0-9]{22}$/.test(track.id);
    const spotifyUrl = isRealSpotifyId 
      ? `https://open.spotify.com/track/${track.id}` 
      : `https://open.spotify.com/search/${encodeURIComponent(track.title + ' ' + (track.artists || 'slmnMORE'))}`;
    li.innerHTML = `
      <div class="track-main-info">
        <div class="track-title-item">
          ${isLatest ? `<span class="latest-badge">NEW</span>` : ''}
          ${showRank && !isLatest ? `<span class="track-rank">${index}</span>` : ''}
          ${track.title}
        </div>
        <div class="track-feat-item">${track.artists || 'slmnMORE'}</div>
      </div>
      <div class="track-right-container">
        <span class="track-duration-item">${track.duration}</span>
        <a href="${spotifyUrl}" target="_blank" class="track-spotify-link" title="Open on Spotify">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" class="spotify-mini-icon"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.337.135-.668.47-.743 3.856-.88 7.15-.502 9.822 1.135.296.18.387.563.205.853zm1.224-2.723c-.226.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.077-1.182-.413.125-.845-.107-.97-.52-.125-.413.107-.847.52-.97 3.665-1.11 8.235-.572 11.34 1.343.367.226.488.707.26 1.07zm.106-2.833C14.793 8.87 9.63 8.7 6.64 9.606c-.477.145-.98-.125-1.126-.603-.145-.477.125-.98.603-1.126 3.447-1.047 9.13-.854 12.65 1.233.43.255.57.813.315 1.243-.255.43-.814.57-1.243.315z"/></svg>
        </a>
      </div>
    `;

    const linkBtn = li.querySelector('.track-spotify-link');
    if (linkBtn) {
      linkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    }

    li.addEventListener('click', () => {
      transitionToTrack(idx, true);
    });
    searchResultsList.appendChild(li);

    if (track.isLatest) {
      const divider = document.createElement('li');
      divider.className = 'tracks-section-divider';
      divider.innerHTML = '<span>POPULAR</span>';
      searchResultsList.appendChild(divider);
    }
  });
}

function renderAlbums() {
  if (!albumsGrid) return;
  albumsGrid.innerHTML = '';
  albums.forEach(album => {
    const div = document.createElement('div');
    div.className = 'album-grid-item';
    div.innerHTML = `
      <div class="album-grid-cover-wrapper">
        <img src="${album.coverUrl}" alt="${album.title}" class="album-grid-cover">
      </div>
      <div class="album-grid-meta">
        <div class="album-grid-title">${album.title}</div>
        <div class="album-grid-sub">${album.type} • ${album.year}</div>
      </div>
    `;
    div.addEventListener('click', () => {
      showAlbumDetails(album);
    });
    albumsGrid.appendChild(div);
  });
}

function showAlbumDetails(album) {
  if (!albumsGrid || !albumDetails) return;
  albumsGrid.style.display = 'none';
  albumDetails.style.display = 'flex';

  if (detailAlbumCover) detailAlbumCover.src = album.coverUrl;
  if (detailAlbumTitle) detailAlbumTitle.textContent = album.title;
  if (detailAlbumType) detailAlbumType.textContent = album.type;
  if (detailAlbumYear) detailAlbumYear.textContent = album.year;

  if (detailAlbumTracks) {
    detailAlbumTracks.innerHTML = '';
    album.tracks.forEach((trackId, index) => {
      const trackIdx = tracks.findIndex(t => t.id === trackId);
      const track = tracks[trackIdx];
      if (!track) return;

      const li = document.createElement('li');
      li.className = `track-item ${trackIdx === currentTrackIndex ? 'playing' : ''}`;
      
      const isRealSpotifyId = /^[a-zA-Z0-9]{22}$/.test(track.id);
      const spotifyUrl = isRealSpotifyId 
        ? `https://open.spotify.com/track/${track.id}` 
        : `https://open.spotify.com/search/${encodeURIComponent(track.title + ' ' + (track.artists || 'slmnMORE'))}`;
      li.innerHTML = `
        <div class="track-main-info">
          <div class="track-title-item">${index + 1}. ${track.title}</div>
          <div class="track-feat-item">${track.artists || 'slmnMORE'}</div>
        </div>
        <div class="track-right-container">
          <span class="track-duration-item">${track.duration}</span>
          <a href="${spotifyUrl}" target="_blank" class="track-spotify-link" title="Open on Spotify">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" class="spotify-mini-icon"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424c-.18.295-.565.387-.86.207-2.377-1.454-5.37-1.783-8.893-.982-.336.075-.668-.135-.744-.47-.077-.337.135-.668.47-.743 3.856-.88 7.15-.502 9.822 1.135.296.18.387.563.205.853zm1.224-2.723c-.226.367-.707.487-1.074.26-2.72-1.672-6.87-2.157-10.077-1.182-.413.125-.845-.107-.97-.52-.125-.413.107-.847.52-.97 3.665-1.11 8.235-.572 11.34 1.343.367.226.488.707.26 1.07zm.106-2.833C14.793 8.87 9.63 8.7 6.64 9.606c-.477.145-.98-.125-1.126-.603-.145-.477.125-.98.603-1.126 3.447-1.047 9.13-.854 12.65 1.233.43.255.57.813.315 1.243-.255.43-.814.57-1.243.315z"/></svg>
          </a>
        </div>
      `;

      const linkBtn = li.querySelector('.track-spotify-link');
      if (linkBtn) {
        linkBtn.addEventListener('click', (e) => {
          e.stopPropagation();
        });
      }

      li.addEventListener('click', () => {
        transitionToTrack(trackIdx, true);
      });
      detailAlbumTracks.appendChild(li);
    });
  }
}

function renderProfile() {
  const tagline = document.getElementById('profile-tagline');
  const bioText = document.getElementById('profile-bio-text');
  if (tagline) tagline.textContent = `"${bio.tagline}"`;
  if (bioText) bioText.textContent = bio.description;
}

function renderSocials() {
  const socialLinksList = document.getElementById('social-links-list');
  const profileSocialsList = document.getElementById('profile-socials-list');
  
  socialLinksList.innerHTML = '';
  if (profileSocialsList) {
    profileSocialsList.innerHTML = '';
  }
  
  bio.socials.forEach(s => {
    const a = document.createElement('a');
    a.href = s.url;
    a.target = '_blank';
    a.className = 'social-link-item';
    a.rel = 'noopener noreferrer';
    
    // Custom SVGs based on icon type
    let svgIcon = '';
    if (s.icon === 'spotify') {
      svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 11.91c2.67-1.17 5.33-1.17 8 0"/><path d="M9 15c2-.5 4-.5 6 0"/><path d="M7 8.5c3.33-1.5 6.67-1.5 10 0"/></svg>`;
    } else if (s.icon === 'instagram') {
      svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>`;
    } else if (s.icon === 'soundcloud') {
      svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 14.5a2.5 2.5 0 0 0 2.5 2.5h15a3 3 0 0 0 .5-5.96 5 5 0 0 0-8.92-1.92A3 3 0 0 0 7 11.5a3 3 0 0 0-1.5 5.5"/><line x1="8.5" x2="8.5" y1="11" y2="17"/><line x1="5.5" x2="5.5" y1="13" y2="17"/><line x1="11.5" x2="11.5" y1="9" y2="17"/><line x1="14.5" x2="14.5" y1="9" y2="17"/><line x1="17.5" x2="17.5" y1="11" y2="17"/></svg>`;
    } else if (s.icon === 'youtube') {
      svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17z"/><polygon points="10 15 15 12 10 9 10 15"/></svg>`;
    }

    a.innerHTML = `${svgIcon} <span>${s.name}</span>`;
    socialLinksList.appendChild(a);

    // Also populate mobile profile list if available
    if (profileSocialsList) {
      const aProfile = a.cloneNode(true);
      profileSocialsList.appendChild(aProfile);
    }
  });
}

function updateActiveTrackListHighlight() {
  const activeTrack = tracks[currentTrackIndex];
  
  // Highlight in Search Pane
  if (searchResultsList) {
    const searchItems = searchResultsList.querySelectorAll('.track-item');
    searchItems.forEach(item => {
      item.classList.toggle('playing', item.dataset.id === activeTrack.id);
    });
  }

  // Highlight in Album details if active
  if (detailAlbumTracks) {
    const albumItems = detailAlbumTracks.querySelectorAll('.track-item');
    albumItems.forEach((item, index) => {
      const album = albums.find(a => a.coverUrl === detailAlbumCover.src);
      if (album) {
        const trackId = album.tracks[index];
        item.classList.toggle('playing', trackId === activeTrack.id);
      }
    });
  }
}

// --- Event Listeners ---
function setupEventListeners() {
  btnPlayPause.addEventListener('click', togglePlay);
  btnPrev.addEventListener('click', prevTrack);
  btnNext.addEventListener('click', nextTrack);
  btnShuffle.addEventListener('click', toggleShuffle);
  btnLoop.addEventListener('click', toggleLoop);
  btnMute.addEventListener('click', toggleMute);

  // Time & Progress Seek
  audio.addEventListener('timeupdate', () => {
    if (!audio.duration) return;
    
    // Update seek bar slider
    const progress = (audio.currentTime / audio.duration) * 100;
    seekBar.value = progress;

    // Update time label
    currentTimeLabel.textContent = formatTime(audio.currentTime);

    // Update scroll lyrics based on track progress
    updateLyricsDisplay();
  });

  audio.addEventListener('play', () => {
    playerWindow.classList.add('is-playing');
    updateLyricsDisplay();
  });

  audio.addEventListener('pause', () => {
    playerWindow.classList.remove('is-playing');
    updateLyricsDisplay();
  });

  audio.addEventListener('loadedmetadata', () => {
    durationTimeLabel.textContent = formatTime(audio.duration);
  });

  audio.addEventListener('ended', () => {
    if (isLoop) {
      audio.currentTime = 0;
      playTrack();
    } else {
      nextTrack();
    }
  });

  seekBar.addEventListener('input', () => {
    const time = (seekBar.value / 100) * audio.duration;
    audio.currentTime = time;
  });

  // Volume Bar
  volumeBar.addEventListener('input', () => {
    audio.volume = volumeBar.value / 100;
    isMuted = audio.volume === 0;
    audio.muted = isMuted;
    btnMute.querySelector('.volume-high').style.display = isMuted ? 'none' : 'block';
    btnMute.querySelector('.volume-mute').style.display = isMuted ? 'block' : 'none';
    
    // Save to localStorage
    localStorage.setItem('player-volume', audio.volume);
    localStorage.setItem('player-muted', isMuted);
  });

  // Tabs Navigation
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      panes.forEach(p => p.classList.remove('active'));
      
      tab.classList.add('active');
      const paneId = `pane-${tab.dataset.tab}`;
      document.getElementById(paneId).classList.add('active');
    });
  });

  // Search input filter
  searchInput.addEventListener('input', (e) => {
    renderSearchList(e.target.value);
  });

  // Album detail back button
  if (btnAlbumBack) {
    btnAlbumBack.addEventListener('click', () => {
      if (albumDetails) albumDetails.style.display = 'none';
      if (albumsGrid) albumsGrid.style.display = 'grid';
    });
  }

  if (widgetPlayBtn) {
    widgetPlayBtn.addEventListener('click', () => {
      const latestIdx = tracks.findIndex(t => t.id === latestReleaseId || t.title.toLowerCase() === latestReleaseTitle.toLowerCase());
      if (latestIdx !== -1) {
        transitionToTrack(latestIdx, true);
      }
    });
  }

  // Latest Release Widget Close Button click listener
  if (btnWidgetClose) {
    btnWidgetClose.addEventListener('click', () => {
      const mainContentGrid = document.querySelector('.main-content-grid');
      if (latestReleaseAside) latestReleaseAside.classList.add('dismissed');
      if (mainContentGrid) mainContentGrid.classList.add('widget-hidden');
      
      // Delay showing the toggle icon until the collapse is in progress (0.5 seconds)
      setTimeout(() => {
        if (btnWidgetToggle && latestReleaseAside && latestReleaseAside.classList.contains('dismissed')) {
          btnWidgetToggle.classList.add('visible');
        }
      }, 500);
    });
  }

  // Latest Release Widget Toggle Button click listener
  if (btnWidgetToggle) {
    btnWidgetToggle.addEventListener('click', () => {
      const mainContentGrid = document.querySelector('.main-content-grid');
      const isHidden = mainContentGrid.classList.contains('widget-hidden');
      if (isHidden) {
        btnWidgetToggle.classList.remove('visible');
        if (latestReleaseAside) latestReleaseAside.classList.remove('dismissed');
        if (mainContentGrid) mainContentGrid.classList.remove('widget-hidden');
      } else {
        btnWidgetToggle.classList.remove('visible');
        if (latestReleaseAside) latestReleaseAside.classList.add('dismissed');
        if (mainContentGrid) mainContentGrid.classList.add('widget-hidden');
        
        setTimeout(() => {
          if (btnWidgetToggle && latestReleaseAside && latestReleaseAside.classList.contains('dismissed')) {
            btnWidgetToggle.classList.add('visible');
          }
        }, 500);
      }
    });
  }

  // Theme Toggle: Toggle player window, widgets AND header elements color
  themeToggle.addEventListener('click', () => {
    const widgets = document.querySelectorAll('.widget, .latest-release-widget');
    const layoutContainer = document.getElementById('main-layout-container');
    
    // Determine the next theme state
    const nextTheme = playerWindow.classList.contains('light-theme') ? 'dark' : 'light';
    applyTheme(nextTheme, playerWindow, widgets, layoutContainer, themeToggleText);
    
    // Persist choice to localStorage
    localStorage.setItem('player-theme', nextTheme);
  });

  // Close player action listener
  if (btnPlayerClose) {
    btnPlayerClose.addEventListener('click', closePlayer);
  }

  // Click on site title to reopen player when closed
  const siteTitle = document.getElementById('site-title');
  if (siteTitle) {
    siteTitle.addEventListener('click', () => {
      const mainContentGrid = document.querySelector('.main-content-grid');
      const siteHeader = document.querySelector('.site-header');
      if (playerWindow && playerWindow.classList.contains('closed')) {
        if (siteHeader) {
          siteHeader.classList.remove('closed');
          siteHeader.classList.remove('show-socials');
        }
        if (playerWindow) playerWindow.classList.remove('closed');
        if (latestReleaseAside) {
          latestReleaseAside.classList.remove('closed');
          latestReleaseAside.classList.remove('dismissed');
        }
        if (mainContentGrid) {
          mainContentGrid.classList.remove('closed');
          mainContentGrid.classList.remove('widget-hidden');
        }
        if (btnWidgetToggle) {
          btnWidgetToggle.classList.remove('visible');
        }
      }
    });
  }

  function closePlayer() {
    // 1. Pause audio elements
    pauseTrack();

    // 2. Add closed state classes for css transitions simultaneously
    const mainContentGrid = document.querySelector('.main-content-grid');
    const siteHeader = document.querySelector('.site-header');

    if (playerWindow) playerWindow.classList.add('closed');
    if (latestReleaseAside) latestReleaseAside.classList.add('closed');
    if (mainContentGrid) mainContentGrid.classList.add('closed');
    if (siteHeader) {
      siteHeader.classList.add('closed');
      siteHeader.classList.add('show-socials');
    }
  }
}

function formatTime(secs) {
  const minutes = Math.floor(secs / 60);
  const seconds = Math.floor(secs % 60);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

// --- Generative Waveform Visualizer ---
function drawVisualizer() {
  visualizerAnimationId = requestAnimationFrame(drawVisualizer);
  ctx.clearRect(0, 0, visualizer.width, visualizer.height);
  
  const width = visualizer.width;
  const height = visualizer.height;
  
  // Decide line color depending on player light/dark theme
  const isLight = playerWindow.classList.contains('light-theme');
  ctx.lineWidth = 2.5 * (window.devicePixelRatio || 1);
  
  // Set drawing options
  const amplitude = isPlaying ? 16 * (audio.volume || 0.8) * (window.devicePixelRatio || 1) : 0.5;
  const speed = isPlaying ? 0.08 : 0.005;
  waveOffset += speed;
  
  // Draw primary waves
  ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  for (let x = 0; x < width; x++) {
    const y = height / 2 + 
              Math.sin(x * 0.02 + waveOffset) * amplitude + 
              Math.cos(x * 0.01 - waveOffset * 0.5) * (amplitude * 0.5);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Draw secondary waves
  ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  for (let x = 0; x < width; x++) {
    const y = height / 2 + 
              Math.sin(x * 0.015 - waveOffset * 0.8) * (amplitude * 0.7) + 
              Math.cos(x * 0.03 + waveOffset * 1.1) * (amplitude * 0.3);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// --- Bootstrap App ---
initApp();
