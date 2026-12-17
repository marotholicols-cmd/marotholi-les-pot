// ===== MAROTHOLI LES-POT - app.js - BRAIN v4.1 - PAY PER SONG =====
// One truth: 1G = M10 | 0.5G = M5.00 | 20G = M200 | Price varies per song
// Split 63% Artist / 23% Platform / 14% Fees
// No wallet, no deposit. Buy = Order ID + EcoCash TXN -> pending -> Admin approves
const SUPABASE_URL = "https://mmkxiniybctmgoozaecp.supabase.co";
const SUPABASE_KEY = "sb_publishable_wWhjXCZ4JWfGlCIG95kzPg_WXqzfVDP";
window.SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_KEY = SUPABASE_KEY;
window.SUPABASE_ANON_KEY = SUPABASE_KEY;
window.LESPOT_VERSION = 'v4.1-pay-per-song';

// ===== CENTRAL RULES =====
const REMOVED_SONG_IDS = ['4f924d31-8873-4ec4-befc-f0d7b2a3d697'];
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
// FIXED: was "M10.00 (1 Grind)" for every song. Now shows real price.
function formatPrice(p){ const g=Number(p||0); return "M"+(g*10).toFixed(2)+" ("+g.toFixed(2)+"G)"; }
window.formatPrice = formatPrice;
function grindToMaloti(g){ return (Number(g||0)*10).toFixed(2); }
window.grindToMaloti = grindToMaloti;
function splitMoney(price){ const p=Number(price||0); return { artist: +(p*0.63).toFixed(4), platform: +(p*0.23).toFixed(4), fees: +(p*0.14).toFixed(4), total: p }; }
window.splitMoney = splitMoney;
function getPreviewRange(start){ const s=Math.max(0, Number(start||0)); return { start: s, end: s+30 }; }
window.getPreviewRange = getPreviewRange;
function fmtTime(sec){ sec=Math.max(0,Math.floor(sec||0)); return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }
window.fmtTime = fmtTime;

// ===== Path cleaning =====
function cleanStoragePath(name){
  return String(name||'').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/_+/g,'_').slice(0,120) || 'file';
}
window.cleanStoragePath = cleanStoragePath;

// ===== CACHE =====
const _urlCache = new Map();
function _cacheGet(k){ const v=_urlCache.get(k); if(!v) return null; if(Date.now()-v.t>3000000){ _urlCache.delete(k); return null; } return v.u; }
function _cacheSet(k,u){ try{ if(_urlCache.size>200) _urlCache.clear(); _urlCache.set(k,{u,t:Date.now()}); }catch(e){} }
window._urlCache = _urlCache;

// ===== COVER BRAIN =====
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

// ===== AUDIO BRAIN =====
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

// ===== AUTH BRAIN =====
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

async function loginUser(email, password){
  const c = window.sb || initSB(); if(!c) return { error: { message: 'Still connecting... reload' } };
  const {data, error} = await c.auth.signInWithPassword({ email: String(email||'').trim().toLowerCase(), password: String(password||'') });
  if(error) return { error };
  if(data?.user) await ensureProfile(data.user, null);
  clearUserCache();
  return { data };
}
window.loginUser = loginUser;

async function logoutUser(){
  try{ const c = window.sb || initSB(); if(c) await c.auth.signOut(); }catch(e){}
  clearUserCache();
  location.href='index.html';
}
window.logoutUser = logoutUser;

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

// LEGACY - kept so old code doesn't crash. No wallet anymore, always 0.
async function getMyBalance(userId){ return 0; }
window.getMyBalance = getMyBalance;

async function hasBoughtSong(userId, songId){
  const c = window.sb || initSB(); if(!c) return false;
  const {data} = await c.from('purchases').select('id').eq('fan_id', userId).eq('song_id', songId).eq('status','approved').maybeSingle();
  return !!data;
}
window.hasBoughtSong = hasBoughtSong;

// Artist earnings from APPROVED purchases only
async function getArtistEarnings(artistId){
  const c = window.sb || initSB(); if(!c) return { earnedM:0, paidM:0, pendingM:0, availableM:0 };
  try{
    let ids = [];
    const {data: s1} = await c.from('songs').select('id').eq('user_id', artistId);
    (s1||[]).forEach(function(s){ if(!ids.includes(s.id)) ids.push(s.id); });
    const {data: s2} = await c.from('songs').select('id').eq('artist_id', artistId);
    (s2||[]).forEach(function(s){ if(!ids.includes(s.id)) ids.push(s.id); });
    let earnedM = 0;
    if(ids.length){
      const {data: buys} = await c.from('purchases').select('price_grind,price').in('song_id', ids).eq('status','approved');
      (buys||[]).forEach(function(b){ earnedM += Number(b.price_grind ?? b.price ?? 0) * 10 * 0.63; });
    }
    let paidM=0, pendingM=0;
    const {data: w} = await c.from('withdrawals').select('*').eq('user_id', artistId);
    (w||[]).forEach(function(x){
      const amt = Number(x.amount_maloti ?? x.amount ?? (x.amount_grind||0)*10 ?? 0);
      const st = String(x.status||'').toLowerCase();
      if(st==='approved') paidM+=amt;
      if(st==='pending') pendingM+=amt;
    });
    const {data: w2} = await c.from('withdrawals').select('*').eq('fan_id', artistId);
    (w2||[]).forEach(function(x){
      if((w||[]).some(function(y){ return String(y.id)===String(x.id); })) return;
      const amt = Number(x.amount_maloti ?? x.amount ?? (x.amount_grind||0)*10 ?? 0);
      const st = String(x.status||'').toLowerCase();
      if(st==='approved') paidM+=amt;
      if(st==='pending') pendingM+=amt;
    });
    return { earnedM: +earnedM.toFixed(2), paidM: +paidM.toFixed(2), pendingM: +pendingM.toFixed(2), availableM: Math.max(0, +(earnedM-paidM-pendingM).toFixed(2)) };
  }catch(e){ return { earnedM:0, paidM:0, pendingM:0, availableM:0 }; }
}
window.getArtistEarnings = getArtistEarnings;

// ONE buy logic - ALL pages use this - Pay Per Song, NO wallet
async function buySongCore(songId, price){
  const c = window.sb || initSB(); if(!c) return { error: { message: 'Still connecting' } };
  const user = await requireLogin(); if(!user) return { error: { message: 'Login required' } };
  if(isRemovedSong(songId)) return { error: { message: 'This song was removed' } };
  const bought = await hasBoughtSong(user.id, songId);
  if(bought) return { already: true };
  const {data: pending} = await c.from('purchases').select('id').eq('fan_id', user.id).eq('song_id', songId).eq('status','pending').maybeSingle();
  if(pending) return { error: { message: 'Already waiting for approval for this song. Check Library.' } };
  const g = Number(price);
  const priceM = (g*10).toFixed(2);
  const orderId = 'LES-' + Math.floor(1000 + Math.random()*9000);
  // FIXED: was "(1 Grind)" for every song. Now shows real Grind.
  if(!confirm('Buy this song for M'+priceM+' ('+g.toFixed(2)+'G)?\n\nOrder: '+orderId+'\nYou will get FULL song in Library after Admin approves.')) return { error: { message: 'Cancelled' } };
  const txId = prompt('Pay M'+priceM+' to EcoCash Merchant 128235\nUse reference: '+orderId+'\n\nEnter your EcoCash Transaction ID:');
  if(!txId || !txId.trim()) return { error: { message: 'Cancelled - no Transaction ID' } };
  const split = splitMoney(g);
  const {error} = await c.from('purchases').insert({ fan_id: user.id, song_id: songId, price_grind: g, fees_grind: split.fees, payment_method: 'EcoCash', status: 'pending', order_id: orderId, tx_id: txId.trim() });
  if(error) return { error };
  return { ok: true, pending: true, order_id: orderId, tx_id: txId.trim() };
}
window.buySongCore = buySongCore;

function shareSongLink(id, title, artist){
  if(isRemovedSong(id)){ alert('❌ This song was removed. Share NTABAZI instead.'); return; }
  const base = location.origin + location.pathname.replace(/[^\/]*$/,'');
  const url = base + "index.html?song=" + id;
  const text = "Listen to " + title + " by " + artist + " on Marotholi Les-Pot: " + url;
  if(navigator.share){ navigator.share({title: title, text: text, url: url}).catch(()=>{}); }
  else { try{ navigator.clipboard.writeText(url); alert("Link copied! " + url); }catch(e){ alert(url); } }
}
window.shareSongLink = shareSongLink;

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
