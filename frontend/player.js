// Marotholi Les-Pot - Persistent Player v5.1 - UPGRADED, SAFE
// ONLY file that declares let currentSong. Do NOT declare it in any .html
let audioEl=null,currentSong=null,_previewTimer=null,_retryOnce=false;
let _queue=[],_queueIndex=-1,_shuffle=false,_repeatMode='off',_shuffleOrder=[],_didAutoNext=false,_lastSave=0;
window.currentSong=null;
function syncCurrent(){window.currentSong=currentSong;}
function getSaved(){try{return JSON.parse(localStorage.getItem('lespot_now_playing')||'null');}catch(e){return null;}}
function saveState(force){
  if(!audioEl||!currentSong)return;
  const now=Date.now();if(!force&&now-_lastSave<2000)return;_lastSave=now;
  try{localStorage.setItem('lespot_now_playing',JSON.stringify({
    id:currentSong.id||'',title:currentSong.title||'Song',
    artist_name:currentSong.artist_name||currentSong.artist||'',artist:currentSong.artist_name||currentSong.artist||'',
    audio_path:currentSong.audio_path||'',url:currentSong.url||'',
    cover_url:currentSong.cover_url||currentSong.cover||'',cover_path:currentSong.cover_path||'',
    preview_start:Number(currentSong.preview_start||0),preview_seconds:30,
    preview_end:Number(currentSong.preview_end||(Number(currentSong.preview_start||0)+30)),
    previewOnly:!!currentSong.previewOnly,time:audioEl.currentTime||0,playing:!audioEl.paused,updated:Date.now()
  }));}catch(e){}
}
function formatTime(s){if(!s||isNaN(s))return'0:00';return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');}
window.formatTime=formatTime;
function coverForPlayer(song){
  try{
    if(song._coverUrl&&String(song._coverUrl).startsWith('http'))return song._coverUrl;
    if(song.cover_url&&String(song.cover_url).startsWith('http'))return song.cover_url;
    if(typeof getCoverUrl==='function'){const c=getCoverUrl(song.cover_path||song.cover_url||song.cover||'');if(c&&c!=='icon.svg')return c;}
  }catch(e){}
  return'icon.svg';
}
function setQueue(list,startIndex){
  try{
    _queue=Array.isArray(list)?list.slice():[];_queueIndex=typeof startIndex==='number'?startIndex:-1;
    _shuffleOrder=_queue.map((_,i)=>i);
    if(_shuffle&&_queueIndex>=0){
      const rest=_shuffleOrder.filter(i=>i!==_queueIndex);
      for(let i=rest.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]];}
      _shuffleOrder=[_queueIndex].concat(rest);
    }
    window.allSongs=_queue;
  }catch(e){}
}
window.setQueue=setQueue;window.getQueue=()=>_queue;
function toggleShuffle(){_shuffle=!_shuffle;try{localStorage.setItem('lespot_shuffle',_shuffle?'1':'0');}catch(e){}if(_queue.length)setQueue(_queue,_queueIndex);return _shuffle;}
window.toggleShuffle=toggleShuffle;
function toggleRepeat(){_repeatMode=_repeatMode==='off'?'all':_repeatMode==='all'?'one':'off';try{localStorage.setItem('lespot_repeat',_repeatMode);}catch(e){}return _repeatMode;}
window.toggleRepeat=toggleRepeat;window.isShuffle=()=>_shuffle;window.getRepeatMode=()=>_repeatMode;
function seekToPct(pct){
  const el=ensureAudio();if(!el||!el.duration)return;
  let t=Math.max(0,Math.min(1,pct))*el.duration;
  if(currentSong&&currentSong.previewOnly){t=Math.max(Number(currentSong.preview_start||0),Math.min(t,Number(currentSong.preview_end||30)));}
  try{el.currentTime=t;}catch(e){}
}
window.seekToPct=seekToPct;
window.getPlayerProgress=function(){const el=ensureAudio();if(!el||!el.duration)return{current:0,duration:0,pct:0};return{current:el.currentTime||0,duration:el.duration||0,pct:(el.currentTime||0)/(el.duration||1)};};

async function setMediaSession(song){
  try{
    if(!('mediaSession'in navigator))return;
    let artworkUrl=coverForPlayer(song);
    if(song.cover_path&&typeof getCoverDisplayUrl==='function'){try{const s=await getCoverDisplayUrl(song.cover_path,3600);if(s&&s!=='icon.svg')artworkUrl=s;}catch(e){}}
    navigator.mediaSession.metadata=new MediaMetadata({title:song.title||'Song',artist:song.artist_name||song.artist||'Marotholi Les-Pot',album:'Marotholi Les-Pot',artwork:[{src:artworkUrl,sizes:'512x512',type:'image/jpeg'}]});
    navigator.mediaSession.setActionHandler('play',()=>togglePlayer());
    navigator.mediaSession.setActionHandler('pause',()=>togglePlayer());
    try{navigator.mediaSession.setActionHandler('nexttrack',()=>playNextInQueue());}catch(e){}
    try{navigator.mediaSession.setActionHandler('previoustrack',()=>playPrevInQueue());}catch(e){}
    document.title=(song.title||'Song')+' - '+(song.artist_name||song.artist||'')+' | Marotholi Les-Pot';
  }catch(e){}
}
function getPlayerUI(){
  const bar=document.getElementById('playerBar');
  if(bar)return{bar,title:document.getElementById('playerTitle'),sub:document.getElementById('playerArtist'),cover:document.getElementById('playerCover'),btn:document.getElementById('playerBtn'),time:null};
  let mini=document.getElementById('miniPlayer');
  if(!mini){
    mini=document.createElement('div');mini.id='miniPlayer';
    mini.style.cssText='position:fixed;bottom:58px;left:10px;right:10px;background:#1e1e1e;border:1px solid #d4ff3f;border-radius:14px;padding:10px;display:flex;align-items:center;gap:10px;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,.5)';
    mini.innerHTML='<img id="miniCover" src="icon.svg" style="width:42px;height:42px;border-radius:10px;object-fit:cover;background:#333;flex-shrink:0"><div style="flex:1;min-width:0"><div id="miniTitle" style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fff">No song</div><div id="miniSub" style="font-size:11px;opacity:.7;color:#fff">Tap to resume</div></div><span id="miniTime" style="font-size:11px;opacity:.7;color:#fff">0:00</span><button id="miniPlayBtn" style="background:#d4ff3f;border:0;width:42px;height:42px;border-radius:50%;font-size:18px;cursor:pointer;flex-shrink:0">▶</button>';
    document.body.appendChild(mini);
    document.getElementById('miniPlayBtn').onclick=toggleMini;
    document.getElementById('miniCover').onclick=toggleMini;
  }
  return{bar:mini,title:document.getElementById('miniTitle'),sub:document.getElementById('miniSub'),cover:document.getElementById('miniCover'),btn:document.getElementById('miniPlayBtn'),time:document.getElementById('miniTime')};
}
function showMiniPlayer(song){
  const ui=getPlayerUI();if(!ui.bar)return;
  if(ui.bar.id==='playerBar'){ui.bar.classList.add('show');ui.bar.style.display='block';}else ui.bar.style.display='flex';
  if(ui.title)ui.title.textContent=song.title||'Song';
  if(ui.sub)ui.sub.textContent=(song.artist_name||song.artist||'')+(song.previewOnly?' • PREVIEW 30s':' • FULL');
  if(ui.cover)ui.cover.src=coverForPlayer(song);
  updateMiniBtn();
}
function updateMiniBtn(){const ui=getPlayerUI();if(!ui.btn||!audioEl)return;ui.btn.textContent=!audioEl.paused?'⏸':'▶';if(ui.time)ui.time.textContent=formatTime(audioEl.currentTime);}
function toggleMini(){togglePlayer();}
function ensureAudio(){
  if(audioEl)return audioEl;
  audioEl=document.getElementById('mainAudio')||Object.assign(new Audio(),{id:'mainAudio',preload:'auto'});
  if(!audioEl.parentNode){audioEl.style.display='none';document.body.appendChild(audioEl);}
  audioEl.setAttribute('playsinline','');
  if(!audioEl._lespotBound){
    audioEl._lespotBound=true;
    audioEl.addEventListener('timeupdate',function(){
      saveState();updateMiniBtn();
      if(currentSong&&currentSong.previewOnly&&currentSong.preview_end&&audioEl.currentTime>=Number(currentSong.preview_end)){
        audioEl.pause();if(_previewTimer)clearInterval(_previewTimer);updateMiniBtn();
        const ui=getPlayerUI();if(ui.sub)ui.sub.textContent=(currentSong.artist_name||currentSong.artist||'')+' • PREVIEW ENDED - Buy for full';
        if(!_didAutoNext){_didAutoNext=true;setTimeout(()=>playNextInQueue(true),600);}
      }
    });
    audioEl.addEventListener('play',()=>{_didAutoNext=false;updateMiniBtn();saveState(true);});
    audioEl.addEventListener('pause',()=>{updateMiniBtn();saveState(true);});
    audioEl.addEventListener('ended',function(){
      if(_repeatMode==='one'&&currentSong){try{audioEl.currentTime=Number(currentSong.preview_start||0);audioEl.play().catch(()=>{});return;}catch(e){}}
      if(currentSong&&currentSong.previewOnly&&_didAutoNext)return;
      playNextInQueue(false);
    });
    audioEl.addEventListener('error',function(){
      if(!_retryOnce&&currentSong&&currentSong.audio_path&&typeof getSongStreamUrl==='function'){
        _retryOnce=true;getSongStreamUrl(currentSong.audio_path,3600).then(fresh=>{if(fresh){audioEl.src=fresh;audioEl.load();audioEl.play().catch(()=>{});}});
      }else{const ui=getPlayerUI();if(ui.sub)ui.sub.textContent='❌ Audio not found - Try again';}
    });
  }
  return audioEl;
}
async function startAudio(saved){
  if(!saved)return;
  if(typeof isRemovedSong==='function'&&isRemovedSong(saved.id)){localStorage.removeItem('lespot_now_playing');return;}
  let url=saved.url||'';
  if(saved.audio_path&&typeof getSongStreamUrl==='function'){const fresh=await getSongStreamUrl(saved.audio_path,3600);if(fresh)url=fresh;}
  if(!url)return;
  saved.url=url;currentSong=saved;syncCurrent();_retryOnce=false;_didAutoNext=false;
  const el=ensureAudio();showMiniPlayer(saved);setMediaSession(saved);
  if(saved.cover_path&&typeof getCoverDisplayUrl==='function'){try{const cu=await getCoverDisplayUrl(saved.cover_path,3600);if(cu&&cu!=='icon.svg'){saved._coverUrl=cu;const ui=getPlayerUI();if(ui.cover)ui.cover.src=cu;}}catch(e){}}
  if(el.src!==url){
    el.pause();el.src=url;el.load();
    el.onloadedmetadata=function(){
      try{let t=Number(saved.time||saved.preview_start||0);if(saved.previewOnly&&el.duration&&t+30>el.duration)t=Math.max(0,el.duration-30);if(t>0&&t<el.duration)el.currentTime=t;}catch(e){}
      if(saved.playing)el.play().catch(()=>updateMiniBtn());updateMiniBtn();
    };
    setTimeout(()=>{if(saved.playing&&el.paused)el.play().catch(()=>{});},300);
  }else{
    try{if(saved.time&&Math.abs(el.currentTime-saved.time)>2)el.currentTime=saved.time;}catch(e){}
    if(saved.playing)el.play().catch(()=>updateMiniBtn());
  }
  updateMiniBtn();
}
async function playSong(song,previewOnly){
  if(!song)return;
  if(typeof isRemovedSong==='function'&&isRemovedSong(song.id)){alert('❌ This song was REMOVED.');return;}
  let url=song.url||song.audio_url||song.audio||song.file_url||null;
  if((!url||url.includes('expired'))&&song.audio_path&&typeof getSongStreamUrl==='function')url=await getSongStreamUrl(song.audio_path,3600);
  if(!url){alert('❌ No audio file for this song.');return;}
  const ps=Number(song.preview_start||song.previewStart||0);
  const toSave={id:song.id||'',title:song.title||'Song',artist_name:song.artist_name||song.artist||'',artist:song.artist_name||song.artist||'',url,audio_url:url,audio_path:song.audio_path||'',cover_url:coverForPlayer(song),cover_path:song.cover_path||'',preview_start:ps,preview_seconds:30,preview_end:previewOnly?ps+30:0,previewOnly:!!previewOnly,playing:true,time:previewOnly?ps:0,updated:Date.now()};
  localStorage.setItem('lespot_now_playing',JSON.stringify(toSave));
  _retryOnce=false;_didAutoNext=false;await startAudio(toSave);
}
function playWithPlayer(url,s,start,end,isFull){
  if(typeof isRemovedSong==='function'&&isRemovedSong(s.id)){alert('❌ This song was REMOVED.');return;}
  const toSave={id:s.id||'',title:s.title||'Song',artist_name:s.artist_name||s.artist||'',artist:s.artist_name||s.artist||'',url,audio_url:url,audio_path:s.audio_path||'',cover_url:coverForPlayer(s),cover_path:s.cover_path||'',preview_start:Number(start||0),preview_seconds:30,preview_end:Number(end||(Number(start||0)+30)),previewOnly:!isFull,playing:true,time:Number(start||0),updated:Date.now()};
  localStorage.setItem('lespot_now_playing',JSON.stringify(toSave));
  try{if(Array.isArray(window.allSongs)&&window.allSongs.length)setQueue(window.allSongs,window.allSongs.findIndex(x=>String(x.id)===String(s.id)));}catch(e){}
  _didAutoNext=false;startAudio(toSave);
}
async function playNextInQueue(isPreviewEnd){
  if(!_queue.length&&Array.isArray(window.allSongs)&&window.allSongs.length)setQueue(window.allSongs,currentSong?window.allSongs.findIndex(x=>String(x.id)===String(currentSong.id)):-1);
  if(!_queue.length)return;
  if(_repeatMode==='one'&&!isPreviewEnd&&currentSong){const el=ensureAudio();try{el.currentTime=Number(currentSong.preview_start||0);el.play().catch(()=>{});}catch(e){}return;}
  let nextIdx=_queueIndex+1;
  if(_shuffle&&_shuffleOrder.length){const pos=_shuffleOrder.indexOf(_queueIndex);if(pos>=0&&pos+1<_shuffleOrder.length)nextIdx=_shuffleOrder[pos+1];else if(_repeatMode==='all')nextIdx=_shuffleOrder[0];else return;}
  else if(nextIdx>=_queue.length){if(_repeatMode==='all')nextIdx=0;else return;}
  _queueIndex=nextIdx;const nextSong=_queue[nextIdx];if(!nextSong)return;
  if(typeof window.previewSong==='function'){try{window.previewSong(nextSong.id);return;}catch(e){}}
  await playSong(nextSong,true);
}
async function playPrevInQueue(){
  if(!_queue.length&&Array.isArray(window.allSongs)&&window.allSongs.length)setQueue(window.allSongs,currentSong?window.allSongs.findIndex(x=>String(x.id)===String(currentSong.id)):-1);
  if(!_queue.length)return;
  const el=ensureAudio();
  if(el&&el.currentTime>3){try{el.currentTime=Number(currentSong?.preview_start||0);}catch(e){}return;}
  let prevIdx=_queueIndex-1;
  if(_shuffle&&_shuffleOrder.length){const pos=_shuffleOrder.indexOf(_queueIndex);prevIdx=pos>0?_shuffleOrder[pos-1]:(_repeatMode==='all'?_shuffleOrder[_shuffleOrder.length-1]:_shuffleOrder[0]);}
  else if(prevIdx<0)prevIdx=_repeatMode==='all'?_queue.length-1:0;
  _queueIndex=prevIdx;const prevSong=_queue[prevIdx];if(!prevSong)return;
  if(typeof window.previewSong==='function'){try{window.previewSong(prevSong.id);return;}catch(e){}}
  await playSong(prevSong,true);
}
window.playNextInQueue=playNextInQueue;window.playPrevInQueue=playPrevInQueue;
window.playNextSong=()=>playNextInQueue(false);window.playPrevSong=()=>playPrevInQueue();
function togglePlayer(){
  const el=ensureAudio();
  if(!el.src){const saved=getSaved();if(saved&&(saved.url||saved.audio_path))startAudio(saved);return;}
  el.paused?el.play().catch(()=>{}):el.pause();updateMiniBtn();saveState(true);
}
function stopSong(){
  if(audioEl){audioEl.pause();audioEl.removeAttribute('src');audioEl.load();}
  currentSong=null;syncCurrent();_queueIndex=-1;_didAutoNext=false;
  localStorage.removeItem('lespot_now_playing');
  try{if('mediaSession'in navigator)navigator.mediaSession.metadata=null;}catch(e){}
  const bar=document.getElementById('miniPlayer');if(bar)bar.style.display='none';
  const mainBar=document.getElementById('playerBar');if(mainBar)mainBar.classList.remove('show');
}
window.playSong=playSong;window.playWithPlayer=playWithPlayer;window.togglePlayer=togglePlayer;
window.stopPlayer=stopSong;window.stopSong=stopSong;window.toggleMini=toggleMini;
document.addEventListener('DOMContentLoaded',function(){
  ensureAudio();
  try{_shuffle=localStorage.getItem('lespot_shuffle')==='1';_repeatMode=localStorage.getItem('lespot_repeat')||'off';}catch(e){}
  const saved=getSaved();
  if(saved&&(saved.url||saved.audio_path)&&Date.now()-(saved.updated||0)<30*60*1000){saved.playing=false;startAudio(saved);}
});
