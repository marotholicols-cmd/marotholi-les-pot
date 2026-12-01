// Marotholi Les-Pot - Persistent Player v5 - UPGRADED, SAFE
// ONE player for whole app. Uses #mainAudio + #playerBar if page has them,
// otherwise creates mini bar. Music resumes across pages.
// Preview = 30s from artist preview_start, Full = after purchase
// NOTE: This is the ONLY file that declares let currentSong. Do NOT declare it in any .html file.

let audioEl = null;
let currentSong = null;
let _previewTimer = null;
let _retryOnce = false;
let _queue = [];
let _queueIndex = -1;
let _shuffle = false;
let _repeatMode = 'off'; // off | all | one
let _shuffleOrder = [];
let _didAutoNext = false; // FIX ONLY: prevents double-next when preview ends

function getSaved() {
  try { return JSON.parse(localStorage.getItem('lespot_now_playing') || 'null'); }
  catch (e) { return null; }
}
function saveState() {
  if (!audioEl || !currentSong) return;
  try {
    const data = {
      id: currentSong.id || '',
      title: currentSong.title || 'Song',
      artist_name: currentSong.artist_name || currentSong.artist || '',
      artist: currentSong.artist_name || currentSong.artist || '',
      audio_path: currentSong.audio_path || '',
      url: currentSong.url || '',
      cover_url: currentSong.cover_url || currentSong.cover || '',
      cover_path: currentSong.cover_path || '',
      preview_start: Number(currentSong.preview_start || 0),
      preview_seconds: 30,
      preview_end: Number(currentSong.preview_end || (Number(currentSong.preview_start || 0) + 30)),
      previewOnly: !!currentSong.previewOnly,
      time: audioEl.currentTime || 0,
      playing: !audioEl.paused,
      updated: Date.now()
    };
    localStorage.setItem('lespot_now_playing', JSON.stringify(data));
  } catch(e) {}
}
function formatTime(s) {
  if (!s || isNaN(s)) return '0:00';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + (sec < 10 ? '0' + sec : sec);
}
window.formatTime = formatTime;
function coverForPlayer(song){
  try{
    if(song._coverUrl && String(song._coverUrl).startsWith('http')) return song._coverUrl;
    if(song.cover_url && String(song.cover_url).startsWith('http')) return song.cover_url;
    if(typeof getCoverUrl==='function'){
      const c=getCoverUrl(song.cover_path||song.cover_url||song.cover||'');
      if(c && c!=='icon.svg') return c;
    }
  }catch(e){}
  if(song.cover_url && String(song.cover_url).startsWith('http')) return song.cover_url;
  return 'icon.svg';
}
// Queue - set by index.html / discover.html
function setQueue(list, startIndex){
  try{
    _queue = Array.isArray(list) ? list.slice() : [];
    _queueIndex = typeof startIndex==='number' ? startIndex : -1;
    _shuffleOrder = _queue.map((_,i)=>i);
    if(_shuffle && _queueIndex>=0){
      const rest = _shuffleOrder.filter(i=>i!==_queueIndex);
      for(let i=rest.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); const t=rest[i]; rest[i]=rest[j]; rest[j]=t; }
      _shuffleOrder = [_queueIndex].concat(rest);
    }
  }catch(e){}
}
window.setQueue = setQueue;
function getQueue(){ return _queue; }
window.getQueue = getQueue;
function toggleShuffle(){
  _shuffle = !_shuffle;
  try{ localStorage.setItem('lespot_shuffle', _shuffle?'1':'0'); }catch(e){}
  if(_queue.length) setQueue(_queue, _queueIndex);
  return _shuffle;
}
window.toggleShuffle = toggleShuffle;
function toggleRepeat(){
  _repeatMode = _repeatMode==='off' ? 'all' : _repeatMode==='all' ? 'one' : 'off';
  try{ localStorage.setItem('lespot_repeat', _repeatMode); }catch(e){}
  return _repeatMode;
}
window.toggleRepeat = toggleRepeat;
function isShuffle(){ return _shuffle; }
window.isShuffle = isShuffle;
function getRepeatMode(){ return _repeatMode; }
window.getRepeatMode = getRepeatMode;
function seekToPct(pct){
  const el = ensureAudio(); if(!el || !el.duration) return;
  try{ el.currentTime = Math.max(0, Math.min(1, pct)) * el.duration; }catch(e){}
}
window.seekToPct = seekToPct;
function getPlayerProgress(){
  const el = ensureAudio(); if(!el || !el.duration) return { current:0, duration:0, pct:0 };
  return { current: el.currentTime||0, duration: el.duration||0, pct: (el.currentTime||0)/(el.duration||1) };
}
window.getPlayerProgress = getPlayerProgress;

async function setMediaSession(song){
  try{
    if(!('mediaSession' in navigator)) return;
    let artworkUrl = coverForPlayer(song);
    if(song.cover_path && typeof getCoverDisplayUrl==='function'){
      try{ const signed = await getCoverDisplayUrl(song.cover_path, 3600); if(signed && signed!=='icon.svg') artworkUrl = signed; }catch(e){}
    }
    const title = song.title || 'Song';
    const artist = song.artist_name || song.artist || 'Marotholi Les-Pot';
    navigator.mediaSession.metadata = new MediaMetadata({ title: title, artist: artist, album: 'Marotholi Les-Pot', artwork: [{src: artworkUrl, sizes: '512x512', type: 'image/jpeg'}] });
    navigator.mediaSession.setActionHandler('play', function(){ togglePlayer(); });
    navigator.mediaSession.setActionHandler('pause', function(){ togglePlayer(); });
    try{ navigator.mediaSession.setActionHandler('nexttrack', function(){ playNextInQueue(); }); }catch(e){}
    try{ navigator.mediaSession.setActionHandler('previoustrack', function(){ playPrevInQueue(); }); }catch(e){}
    if(document.title) document.title = title + ' - ' + artist + ' | Marotholi Les-Pot';
  }catch(e){}
}
function getPlayerUI() {
  const bar = document.getElementById('playerBar');
  if (bar) {
    return { bar: bar, title: document.getElementById('playerTitle'), sub: document.getElementById('playerArtist'), cover: document.getElementById('playerCover'), btn: document.getElementById('playerBtn'), time: null };
  }
  let mini = document.getElementById('miniPlayer');
  if (!mini) {
    mini = document.createElement('div');
    mini.id = 'miniPlayer';
    mini.style.cssText = 'position:fixed;bottom:58px;left:10px;right:10px;background:#1e1e1e;border:1px solid #d4ff3f;border-radius:14px;padding:10px;display:flex;align-items:center;gap:10px;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,0.5)';
    mini.innerHTML = '<img id="miniCover" src="icon.svg" style="width:42px;height:42px;border-radius:10px;object-fit:cover;background:#333;flex-shrink:0">' +
      '<div style="flex:1;min-width:0"><div id="miniTitle" style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">No song</div>' +
      '<div id="miniSub" style="font-size:11px;opacity:.7;color:#fff">Tap to resume</div></div>' +
      '<span id="miniTime" style="font-size:11px;opacity:.7;color:#fff;flex-shrink:0">0:00</span>' +
      '<button id="miniPlayBtn" style="background:#d4ff3f;border:0;width:42px;height:42px;border-radius:50%;font-size:18px;cursor:pointer;flex-shrink:0">▶</button>';
    document.body.appendChild(mini);
    document.getElementById('miniPlayBtn').onclick = toggleMini;
    document.getElementById('miniCover').onclick = toggleMini;
  }
  return { bar: mini, title: document.getElementById('miniTitle'), sub: document.getElementById('miniSub'), cover: document.getElementById('miniCover'), btn: document.getElementById('miniPlayBtn'), time: document.getElementById('miniTime') };
}
// FIX ONLY: playerBar needs .show + block, mini needs flex. Was flex for both = broken layout on Home.
function showMiniPlayer(song) {
  const ui = getPlayerUI();
  if (!ui.bar) return;
  if(ui.bar.id==='playerBar'){ ui.bar.classList.add('show'); ui.bar.style.display='block'; }
  else { ui.bar.style.display = 'flex'; }
  if (ui.bar.classList && ui.bar.id!=='playerBar') ui.bar.classList.add('show');
  if (ui.title) ui.title.textContent = song.title || 'Song';
  if (ui.sub) ui.sub.textContent = (song.artist_name || song.artist || '') + (song.previewOnly ? ' • PREVIEW 30s' : ' • FULL');
  if (ui.cover) ui.cover.src = coverForPlayer(song);
  updateMiniBtn();
}
function updateMiniBtn() {
  const ui = getPlayerUI();
  if (!ui.btn || !audioEl) return;
  const isPlaying = !audioEl.paused;
  ui.btn.textContent = isPlaying ? '⏸' : '▶';
  if (ui.time) ui.time.textContent = formatTime(audioEl.currentTime);
}
function toggleMini() { togglePlayer(); }
function ensureAudio() {
  if (audioEl) return audioEl;
  const existing = document.getElementById('mainAudio');
  if (existing) { audioEl = existing; }
  else {
    audioEl = new Audio();
    audioEl.id = 'mainAudio';
    audioEl.preload = 'auto';
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);
  }
  audioEl.setAttribute('playsinline', '');
  if (!audioEl._lespotBound) {
    audioEl._lespotBound = true;
    audioEl.addEventListener('timeupdate', function() {
      saveState();
      updateMiniBtn();
      if (currentSong && currentSong.previewOnly && currentSong.preview_end) {
        if (audioEl.currentTime >= Number(currentSong.preview_end)) {
          audioEl.pause();
          if (_previewTimer) clearInterval(_previewTimer);
          updateMiniBtn();
          const ui = getPlayerUI();
          if (ui.sub) ui.sub.textContent = (currentSong.artist_name || currentSong.artist || '') + ' • PREVIEW ENDED - Buy for full';
          // FIX ONLY: guard - ended event also fires, don't skip 2 songs
          if(!_didAutoNext){ _didAutoNext=true; setTimeout(function(){ playNextInQueue(true); }, 600); }
        }
      }
    });
    audioEl.addEventListener('play', function() { _didAutoNext=false; updateMiniBtn(); saveState(); });
    audioEl.addEventListener('pause', function() { updateMiniBtn(); saveState(); });
    audioEl.addEventListener('ended', function() {
      if (_repeatMode==='one' && currentSong) {
        try{ audioEl.currentTime = Number(currentSong.preview_start||0); audioEl.play().catch(function(){}); return; }catch(e){}
      }
      if (!currentSong || !currentSong.previewOnly) {
        if(_repeatMode!=='all' && _queue.length===0) localStorage.removeItem('lespot_now_playing');
      }
      updateMiniBtn();
      // FIX ONLY: if preview already auto-nexted, don't do it again
      if(currentSong && currentSong.previewOnly && _didAutoNext) return;
      playNextInQueue(false);
    });
    audioEl.addEventListener('error', function() {
      console.log('Audio error:', audioEl.src);
      if(!_retryOnce && currentSong && currentSong.audio_path && typeof getSongStreamUrl==='function'){
        _retryOnce=true;
        getSongStreamUrl(currentSong.audio_path, 3600).then(function(fresh){
          if(fresh && audioEl){ audioEl.src=fresh; audioEl.load(); audioEl.play().catch(function(){}); }
        });
      } else {
        const ui=getPlayerUI(); if(ui.sub) ui.sub.textContent='❌ Audio not found - Try again';
      }
    });
  }
  return audioEl;
}
async function startAudio(saved) {
  if (!saved) return;
  if(typeof isRemovedSong==='function' && isRemovedSong(saved.id)){ localStorage.removeItem('lespot_now_playing'); return; }
  let url = saved.url || '';
  if(saved.audio_path && typeof getSongStreamUrl==='function'){
    const fresh = await getSongStreamUrl(saved.audio_path, 3600);
    if(fresh) url = fresh;
  }
  if(!url) return;
  saved.url = url;
  currentSong = saved;
  _retryOnce=false; _didAutoNext=false;
  const el = ensureAudio();
  showMiniPlayer(saved);
  setMediaSession(saved);
  if(saved.cover_path && typeof getCoverDisplayUrl==='function'){
    try{ const cu = await getCoverDisplayUrl(saved.cover_path, 3600); if(cu && cu!=='icon.svg'){ saved._coverUrl = cu; const ui=getPlayerUI(); if(ui.cover) ui.cover.src = cu; setMediaSession(saved); } }catch(e){}
  }
  const isSame = el.src && (el.src === url);
  if (!isSame) {
    el.pause();
    el.src = url;
    el.load();
    el.onloadedmetadata = function() {
      try {
        let t = Number(saved.time || saved.preview_start || 0);
        if(saved.previewOnly && el.duration && t + 1 >= el.duration) t = 0;
        if(saved.previewOnly && el.duration && t + 30 > el.duration) t = Math.max(0, el.duration - 30);
        if (t > 0 && t < el.duration) el.currentTime = t;
      } catch(e) {}
      if (saved.playing) el.play().catch(function(){ updateMiniBtn(); });
      updateMiniBtn();
    };
    setTimeout(function(){ if (saved.playing && el.paused) el.play().catch(function(){}); }, 300);
  } else {
    try { if (saved.time && Math.abs(el.currentTime - saved.time) > 2) el.currentTime = saved.time; } catch(e) {}
    if (saved.playing) el.play().catch(function(){ updateMiniBtn(); });
  }
  updateMiniBtn();
}
async function playSong(song, previewOnly) {
  if (!song) return;
  if(typeof isRemovedSong==='function' && isRemovedSong(song.id)){ alert('❌ This song was REMOVED. One Song, One Home rule.'); return; }
  let url = song.url || song.audio_url || song.audio || song.file_url || null;
  if ((!url || url.includes('expired')) && song.audio_path && typeof getSongStreamUrl === 'function') {
    url = await getSongStreamUrl(song.audio_path, 3600);
  }
  if (!url && song.audio_path && typeof getSongStreamUrl==='function') url = await getSongStreamUrl(song.audio_path, 3600);
  if (!url) { alert('❌ No audio file for this song.\n\nCheck Supabase > Storage > songs bucket.'); return; }
  const previewStart = Number(song.preview_start || song.previewStart || 0);
  const toSave = {
    id: song.id || '', title: song.title || 'Song',
    artist_name: song.artist_name || song.artist || '', artist: song.artist_name || song.artist || '',
    url: url, audio_url: url, audio_path: song.audio_path || '',
    cover_url: coverForPlayer(song), cover_path: song.cover_path || '',
    preview_start: previewStart, preview_seconds: 30,
    preview_end: previewOnly ? previewStart + 30 : 0,
    previewOnly: !!previewOnly, playing: true,
    time: previewOnly ? previewStart : 0, updated: Date.now()
  };
  localStorage.setItem('lespot_now_playing', JSON.stringify(toSave));
  if (_previewTimer) clearInterval(_previewTimer);
  _retryOnce=false; _didAutoNext=false;
  await startAudio(toSave);
  setMediaSession(toSave);
}
function playWithPlayer(url, s, start, end, isFull) {
  if(typeof isRemovedSong==='function' && isRemovedSong(s.id)){ alert('❌ This song was REMOVED.'); return; }
  const song = Object.assign({}, s, { url: url, audio_url: url, preview_start: Number(start || 0), preview_seconds: 30, preview_end: Number(end || (Number(start || 0) + 30)), previewOnly: !isFull });
  const toSave = { id: song.id || '', title: song.title || 'Song', artist_name: song.artist_name || song.artist || '', artist: song.artist_name || song.artist || '', url: url, audio_url: url, audio_path: song.audio_path||'', cover_url: coverForPlayer(song), cover_path: song.cover_path || '', preview_start: Number(start || 0), preview_seconds: 30, preview_end: Number(end || (Number(start || 0) + 30)), previewOnly: !isFull, playing: true, time: Number(start || 0), updated: Date.now() };
  localStorage.setItem('lespot_now_playing', JSON.stringify(toSave));
  try{ if(typeof window.allSongs!=='undefined' && Array.isArray(window.allSongs) && window.allSongs.length){ setQueue(window.allSongs, window.allSongs.findIndex(function(x){ return String(x.id)===String(song.id); })); } }catch(e){}
  _didAutoNext=false;
  startAudio(toSave);
  setMediaSession(toSave);
}
async function playNextInQueue(isPreviewEnd){
  if(!_queue.length && typeof window.allSongs!=='undefined' && Array.isArray(window.allSongs) && window.allSongs.length){
    setQueue(window.allSongs, currentSong ? window.allSongs.findIndex(function(x){ return String(x.id)===String(currentSong.id); }) : -1);
  }
  if(!_queue.length) return;
  if(_repeatMode==='one' && !isPreviewEnd){
    if(currentSong) { const el=ensureAudio(); try{ el.currentTime = Number(currentSong.preview_start||0); el.play().catch(function(){}); }catch(e){} }
    return;
  }
  let nextIdx = _queueIndex + 1;
  if(_shuffle && _shuffleOrder.length){
    const pos = _shuffleOrder.indexOf(_queueIndex);
    if(pos>=0 && pos+1<_shuffleOrder.length) nextIdx = _shuffleOrder[pos+1];
    else if(_repeatMode==='all') nextIdx = _shuffleOrder[0];
    else return;
  } else {
    if(nextIdx>=_queue.length){
      if(_repeatMode==='all') nextIdx=0;
      else return;
    }
  }
  _queueIndex = nextIdx;
  const nextSong = _queue[nextIdx];
  if(!nextSong) return;
  if(typeof window.previewSong==='function'){
    try{ window.previewSong(nextSong.id); return; }catch(e){}
  }
  await playSong(nextSong, true);
}
async function playPrevInQueue(){
  if(!_queue.length && typeof window.allSongs!=='undefined' && Array.isArray(window.allSongs) && window.allSongs.length){
    setQueue(window.allSongs, currentSong ? window.allSongs.findIndex(function(x){ return String(x.id)===String(currentSong.id); }) : -1);
  }
  if(!_queue.length) return;
  const el = ensureAudio();
  if(el && el.currentTime>3){ try{ el.currentTime = Number(currentSong?.preview_start||0); }catch(e){} return; }
  let prevIdx = _queueIndex - 1;
  if(_shuffle && _shuffleOrder.length){
    const pos = _shuffleOrder.indexOf(_queueIndex);
    if(pos>0) prevIdx = _shuffleOrder[pos-1];
    else if(_repeatMode==='all') prevIdx = _shuffleOrder[_shuffleOrder.length-1];
    else prevIdx = _shuffleOrder[0];
  } else {
    if(prevIdx<0) prevIdx = _repeatMode==='all' ? _queue.length-1 : 0;
  }
  _queueIndex = prevIdx;
  const prevSong = _queue[prevIdx];
  if(!prevSong) return;
  if(typeof window.previewSong==='function'){ try{ window.previewSong(prevSong.id); return; }catch(e){} }
  await playSong(prevSong, true);
}
function playNextSong(){ return playNextInQueue(false); }
function playPrevSong(){ return playPrevInQueue(); }
window.playNextInQueue = playNextInQueue;
window.playPrevInQueue = playPrevInQueue;
window.playNextSong = playNextSong;
window.playPrevSong = playPrevSong;

function togglePlayer() {
  const el = ensureAudio();
  if (!el.src) {
    const saved = getSaved();
    if (saved && (saved.url || saved.audio_path)) { startAudio(saved); return; }
    return;
  }
  if (el.paused) { el.play().catch(function(){}); } else { el.pause(); }
  updateMiniBtn(); saveState();
}
function stopPlayer() { stopSong(); }
function stopSong() {
  if (audioEl) { audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load(); }
  currentSong = null;
  _queueIndex = -1; _didAutoNext=false;
  localStorage.removeItem('lespot_now_playing');
  try{ if('mediaSession' in navigator) navigator.mediaSession.metadata = null; }catch(e){}
  const bar = document.getElementById('miniPlayer'); if (bar) bar.style.display = 'none';
  const mainBar = document.getElementById('playerBar'); if (mainBar) mainBar.classList.remove('show');
  updateMiniBtn();
}
window.playSong = playSong;
window.playWithPlayer = playWithPlayer;
window.togglePlayer = togglePlayer;
window.stopPlayer = stopPlayer;
window.stopSong = stopSong;
window.toggleMini = toggleMini;

document.addEventListener('DOMContentLoaded', function() {
  ensureAudio();
  try{ _shuffle = localStorage.getItem('lespot_shuffle')==='1'; }catch(e){}
  try{ _repeatMode = localStorage.getItem('lespot_repeat')||'off'; }catch(e){}
  const saved = getSaved();
  if (saved && (saved.url || saved.audio_path) && Date.now() - (saved.updated || 0) < 30 * 60 * 1000) {
    saved.playing = false;
    startAudio(saved);
    updateMiniBtn();
  }
});