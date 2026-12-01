// ===== MAROTHOLI LES-POT - app.js - BRAIN v3 - UPGRADED, SAFE =====
// One truth: 1G = M10 FIXED | Split 63% Artist / 23% Platform / 14% Fees
// One truth: purchases.fan_id + profiles.grind_balance - NEVER buyer_id / balance_grind
// v3 keeps ALL v2 function names. No file breaks. Only faster + real auth.
const SUPABASE_URL = "https://mmkxiniybctmgoozaecp.supabase.co";
const SUPABASE_KEY = "sb_publishable_wWhjXCZ4JWfGlCIG95kzPg_WXqzfVDP";
window.SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_KEY = SUPABASE_KEY;
window.SUPABASE_ANON_KEY = SUPABASE_KEY;
window.LESPOT_VERSION = 'v3-fixed';

// ===== CENTRAL RULES - One place, all pages obey =====
const REMOVED_SONG_IDS = ['4f924d31-8873-4ec4-befc-f0d7b2a3d697']; // MAMA - One Song, One Home
window.REMOVED_SONG_IDS = REMOVED_SONG_IDS;
function isRemovedSong(id){ return REMOVED_SONG_IDS.includes(String(id||'')); }
window.isRemovedSong = isRemovedSong;
function isRemoved(id){ return isRemovedSong(id); }
window.isRemoved = isRemoved;

let sb = null;
function initSB(){
  if(sb && sb.auth) return sb;
  if(!window.supabase || !window.supabase.createClient){
    console.log("Supabase library not loaded yet");
    return null;
  }
  try{
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    window.sb = sb;
    return sb;
  }catch(e){ console.log("createClient failed", e); return null; }
}
window.initSB = initSB;
window.getSB = function(){ if(window.sb) return window.sb; return initSB(); };
function getSB(){ return window.sb || initSB(); }
window.getSB2 = getSB;

// ===== Helpers - Money / Text =====
function escHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
window.escHtml = escHtml;
function formatPrice(p){ const g=Number(p||0); return g.toFixed(2)+" G = M"+(g*10).toFixed(2); }
window.formatPrice = formatPrice;
function grindToMaloti(g){ return (Number(g||0)*10).toFixed(2); }
window.grindToMaloti = grindToMaloti;
function splitMoney(price){ const p=Number(price||0); return { artist: +(p*0.63).toFixed(4), platform: +(p*0.23).toFixed(4), fees: +(p*0.14).toFixed(4), total: p }; }
window.splitMoney = splitMoney;
function getPreviewRange(start){ const s=Math.max(0, Number(start||0)); return { start: s, end: s+30 }; }
window.getPreviewRange = getPreviewRange;
function fmtTime(sec){ sec=Math.max(0,Math.floor(sec||0)); return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }
window.fmtTime = fmtTime;

// ===== Path cleaning - Upload + Brain agree =====
function cleanStoragePath(name){
  return String(name||'').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/_+/g,'_').slice(0,120) || 'file';
}
window.cleanStoragePath = cleanStoragePath;

// ===== CACHE - Makes app feel instant, like Spotify =====
const _urlCache = new Map();
function _cacheGet(k){ const v=_urlCache.get(k); if(!v) return null; if(Date.now()-v.t>3000000){ _urlCache.delete(k); return null; } return v.u; }
function _cacheSet(k,u){ try{ if(_urlCache.size>200) _urlCache.clear(); _urlCache.set(k,{u,t:Date.now()}); }catch(e){} }
window._urlCache = _urlCache;

// ===== COVER BRAIN - Always returns something usable =====
function getCoverUrl(path){
  if(!path || String(path)==='null' || String(path)==='undefined') return 'icon.svg';
  const p=String(path).trim();
  if(p.startsWith('http')) return p;
  if(p.startsWith('icon.svg')) return 'icon.svg';
  let clean=p.replace(/^covers\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const c = window.sb || initSB();
  if(!c) return 'icon.svg';
  try{ const {data} = c.storage.from('covers').getPublicUrl(clean); return data?.publicUrl || 'icon.svg'; }catch(e){ return 'icon.svg'; }
}
window.getCoverUrl = getCoverUrl;

async function getCoverSignedUrl(path, expires){
  if(!path) return 'icon.svg';
  if(String(path).startsWith('http')) return String(path);
  const c = window.sb || initSB(); if(!c) return 'icon.svg';
  let clean=String(path).replace(/^covers\//,'');
  const ck='cover:'+clean; const hit=_cacheGet(ck); if(hit) return hit;
  try{
    const {data, error} = await c.storage.from('covers').createSignedUrl(clean, expires||3600);
    if(!error && data?.signedUrl){ _cacheSet(ck,data.signedUrl); return data.signedUrl; }
  }catch(e){}
  return getCoverUrl(path);
}
window.getCoverSignedUrl = getCoverSignedUrl;

async function getCoverDisplayUrl(path, expires){
  if(!path || String(path)==='null' || String(path)==='undefined') return 'icon.svg';
  const p=String(path).trim();
  if(p.startsWith('http')) return p;
  if(p.startsWith('icon.svg')) return 'icon.svg';
  const c = window.sb || initSB(); if(!c) return 'icon.svg';
  let clean=p.replace(/^covers\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const ck='cover:'+clean; const hit=_cacheGet(ck); if(hit) return hit;
  try{
    const {data, error} = await c.storage.from('covers').createSignedUrl(clean, expires||3600);
    if(!error && data?.signedUrl){ _cacheSet(ck,data.signedUrl); return data.signedUrl; }
  }catch(e){}
  return getCoverUrl(path);
}
window.getCoverDisplayUrl = getCoverDisplayUrl;

// ===== AUDIO BRAIN - Always returns a stream URL =====
async function getSongStreamUrl(path, expires){
  if(!path) return null;
  if(String(path).startsWith('http')) return path;
  const c = window.sb || initSB(); if(!c) return null;
  let clean=String(path).replace(/^songs\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const ck='song:'+clean; const hit=_cacheGet(ck); if(hit) return hit;
  try{
    const {data, error} = await c.storage.from('songs').createSignedUrl(clean, expires||3600);
    if(error) throw error;
    if(data?.signedUrl){ _cacheSet(ck,data.signedUrl); return data.signedUrl; }
    return null;
  }catch(e){
    try{
      const {data} = await c.storage.from('songs').getPublicUrl(clean);
      if(data?.publicUrl){ _cacheSet(ck,data.publicUrl); return data.publicUrl; }
    }catch(e2){}
    console.log("Stream URL error", e.message);
    return null;
  }
}
window.getSongStreamUrl = getSongStreamUrl;

// ===== AUTH BRAIN - REAL Sign Up / Login - Saves real details =====
let _userCache=null; let _userCacheTime=0;
async function getCurrentUser(){
  if(_userCache && Date.now()-_userCacheTime<30000) return _userCache;
  const c = window.sb || initSB(); if(!c) return null;
  try{
    const {data} = await c.auth.getUser();
    _userCache = data?.user || null; _userCacheTime=Date.now();
    return _userCache;
  }catch(e){ console.log('getUser failed', e.message); return null; }
}
window.getCurrentUser = getCurrentUser;
function clearUserCache(){ _userCache=null; _userCacheTime=0; }
window.clearUserCache = clearUserCache;

// Create profile if missing - fixes balance 0 / no name bug
async function ensureProfile(user, extra){
  if(!user) return null;
  const c = window.sb || initSB(); if(!c) return null;
  try{
    const {data} = await c.from('profiles').select('id').eq('id', user.id).maybeSingle();
    if(data) return data;
    const payload = { id: user.id, email: user.email||'', full_name: (extra&&extra.full_name)||user.user_metadata?.full_name||'', display_name: (extra&&extra.display_name)||user.user_metadata?.display_name||'', username: (extra&&extra.username)||'', phone: (extra&&extra.phone)||'', grind_balance: 0, created_at: new Date().toISOString() };
    const {data:ins, error} = await c.from('profiles').insert(payload).select('id').maybeSingle();
    if(error) console.log('ensureProfile', error.message);
    return ins||payload;
  }catch(e){ console.log('ensureProfile failed', e.message); return null; }
}
window.ensureProfile = ensureProfile;

// REAL SIGN UP - used by auth.html
async function signUpUser(opts){
  const c = window.sb || initSB(); if(!c) return { error: { message: 'Still connecting... reload' } };
  const email=String(opts.email||'').trim().toLowerCase();
  const password=String(opts.password||'');
  if(!email || !email.includes('@')) return { error: { message: 'Enter a valid email' } };
  if(password.length<6) return { error: { message: 'Password must be 6+ characters' } };
  const {data, error} = await c.auth.signUp({ email, password, options: { data: { full_name: opts.full_name||'', display_name: opts.full_name||'', username: opts.username||'' } } });
  if(error) return { error };
  if(data?.user) await ensureProfile(data.user, opts);
  clearUserCache();
  return { data };
}
window.signUpUser = signUpUser;

// REAL LOGIN
async function loginUser(email, password){
  const c = window.sb || initSB(); if(!c) return { error: { message: 'Still connecting... reload' } };
  const {data, error} = await c.auth.signInWithPassword({ email: String(email||'').trim().toLowerCase(), password: String(password||'') });
  if(error) return { error };
  if(data?.user) await ensureProfile(data.user, null);
  clearUserCache();
  return { data };
}
window.loginUser = loginUser;

// LOGOUT - clears cache + likes stay safe
async function logoutUser(){
  try{ const c = window.sb || initSB(); if(c) await c.auth.signOut(); }catch(e){}
  clearUserCache();
  location.href='index.html';
}
window.logoutUser = logoutUser;

// FIX ONLY: was auth.html - Index uses account.html, now both agree. Keep next param so Buy returns after login.
async function requireLogin(){
  for(let i=0;i<5;i++){
    const c = window.sb || initSB();
    if(c) break;
    await new Promise(r=>setTimeout(r,300));
  }
  const u = await getCurrentUser();
  if(!u){ alert("Please login first - Sign up is FREE"); location.href='account.html?mode=login'; return null; }
  await ensureProfile(u, null);
  return u;
}
window.requireLogin = requireLogin;

// FIX ONLY: was .single() - crashed if profile missing. Now maybeSingle + safe 0.
async function getMyBalance(userId){
  const c = window.sb || initSB(); if(!c) return 0;
  const uid = userId || (await getCurrentUser())?.id;
  if(!uid) return 0;
  try{
    const {data} = await c.from('profiles').select('grind_balance').eq('id', uid).maybeSingle();
    return Number(data?.grind_balance || 0);
  }catch(e){ return 0; }
}
window.getMyBalance = getMyBalance;

async function hasBoughtSong(userId, songId){
  const c = window.sb || initSB(); if(!c) return false;
  const {data} = await c.from('purchases').select('id').eq('fan_id', userId).eq('song_id', songId).eq('status','approved').maybeSingle();
  return !!data;
}
window.hasBoughtSong = hasBoughtSong;

// ONE buy logic - all pages use this, no double charge
async function buySongCore(songId, price){
  const c = window.sb || initSB(); if(!c) return { error: { message: 'Still connecting' } };
  const user = await requireLogin(); if(!user) return { error: { message: 'Login required' } };
  if(isRemovedSong(songId)) return { error: { message: 'This song was removed' } };
  const bought = await hasBoughtSong(user.id, songId);
  if(bought) return { already: true };
  const bal = await getMyBalance(user.id);
  if(bal < Number(price)) return { error: { message: 'Not enough Grinds. You have '+bal.toFixed(2)+' G, need '+Number(price).toFixed(2)+' G' }, needDeposit: true };
  const split = splitMoney(price);
  const {error} = await c.from('purchases').insert({ fan_id: user.id, song_id: songId, price_grind: Number(price), fees_grind: split.fees, payment_method: 'Wallet', status: 'approved' });
  if(error) return { error };
  await c.from('profiles').update({ grind_balance: bal - Number(price) }).eq('id', user.id);
  try{
    const {data:songRow} = await c.from('songs').select('user_id,artist_id').eq('id', songId).single();
    const artistId = songRow?.user_id || songRow?.artist_id;
    if(artistId && String(artistId)!==String(user.id)){
      const {data:ap} = await c.from('profiles').select('grind_balance').eq('id', artistId).single();
      await c.from('profiles').update({ grind_balance: Number(ap?.grind_balance||0)+split.artist }).eq('id', artistId);
    }
  }catch(e){}
  return { ok: true };
}
window.buySongCore = buySongCore;

// FIX ONLY: was location.origin + "/index.html" - broke in subfolder. Now builds from current folder.
function shareSongLink(id, title, artist){
  if(isRemovedSong(id)){ alert('❌ This song was removed. Share NTABAZI instead.'); return; }
  const base = location.origin + location.pathname.replace(/[^\/]*$/,'');
  const url = base + "index.html?song=" + id;
  const text = "Listen to " + title + " by " + artist + " on Marotholi Les-Pot: " + url;
  if(navigator.share){ navigator.share({title: title, text: text, url: url}).catch(()=>{}); }
  else { try{ navigator.clipboard.writeText(url); alert("Link copied! " + url); }catch(e){ alert(url); } }
}
window.shareSongLink = shareSongLink;

// ===== Songs helper - shared by Home + Discover =====
async function fetchAllSongs(){
  const c = window.sb || initSB(); if(!c) return [];
  const {data, error} = await c.from('songs').select('*').order('created_at',{ascending:false});
  if(error) throw error;
  return (data||[]).filter(s=>!isRemovedSong(s.id));
}
window.fetchAllSongs = fetchAllSongs;

document.addEventListener('DOMContentLoaded', function(){ initSB(); });
if(window.supabase) initSB();
let _sbRetry=0;
const _sbTimer=setInterval(function(){
  if(window.sb || _sbRetry>10){ clearInterval(_sbTimer); return; }
  _sbRetry++; initSB();
},500);