// ===== MAROTHOLI LES-POT - app.js - BRAIN v4.2 - PAY PER SONG =====
// One truth: 1G = M10 | 0.5G = M5.00 | Split 63% Artist / 23% Platform / 14% Fees
const SUPABASE_URL = "https://mmkxiniybctmgoozaecp.supabase.co";
const SUPABASE_KEY = "sb_publishable_wWhjXCZ4JWfGlCIG95kzPg_WXqzfVDP";
window.SUPABASE_URL=SUPABASE_URL; window.SUPABASE_KEY=SUPABASE_KEY; window.SUPABASE_ANON_KEY=SUPABASE_KEY;
window.LESPOT_VERSION='v4.2-pay-per-song';
window.GRINDPAY_URL="https://mmkxiniybctmgoozaecp.supabase.co/functions/v1/grindpay";
window.MERCHANT_CODE="128235";
window.MPESA_TILL="PUT_YOUR_MPESA_TILL_HERE";

const REMOVED_SONG_IDS=['4f924d31-8873-4ec4-befc-f0d7b2a3d697'];
window.REMOVED_SONG_IDS=REMOVED_SONG_IDS;
function isRemovedSong(id){return REMOVED_SONG_IDS.includes(String(id||''));}
window.isRemovedSong=isRemovedSong; window.isRemoved=isRemovedSong;

let sb=null;
function initSB(){
  if(sb&&sb.auth)return sb;
  if(!window.supabase||!window.supabase.createClient)return null;
  try{sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});window.sb=sb;return sb;}
  catch(e){console.log("createClient failed",e);return null;}
}
window.initSB=initSB;
function getSB(){return window.sb||initSB();}
window.getSB=getSB; window.getSB2=getSB;

function escHtml(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
window.escHtml=escHtml;
function formatPrice(p){const g=Number(p||0);return "M"+(g*10).toFixed(2)+" ("+g.toFixed(2)+"G)";}
window.formatPrice=formatPrice;
function grindToMaloti(g){return (Number(g||0)*10).toFixed(2);}
window.grindToMaloti=grindToMaloti;
function splitMoney(price){const p=Number(price||0);return{artist:+(p*0.63).toFixed(4),platform:+(p*0.23).toFixed(4),fees:+(p*0.14).toFixed(4),total:p};}
window.splitMoney=splitMoney;
function getPreviewRange(start){const s=Math.max(0,Number(start||0));return{start:s,end:s+30};}
window.getPreviewRange=getPreviewRange;
function fmtTime(sec){sec=Math.max(0,Math.floor(sec||0));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
window.fmtTime=fmtTime;
function cleanPhone(p){return String(p||'').replace(/\D/g,'').replace(/^266/,'');}
window.cleanPhone=cleanPhone;
function isValidLesothoPhone(p){return /^[0-9]{8}$/.test(cleanPhone(p));}
window.isValidLesothoPhone=isValidLesothoPhone;
function cleanStoragePath(name){return String(name||'').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/_+/g,'_').slice(0,120)||'file';}
window.cleanStoragePath=cleanStoragePath;

const _urlCache=new Map();
function _cacheGet(k){const v=_urlCache.get(k);if(!v)return null;if(Date.now()-v.t>3000000){_urlCache.delete(k);return null;}return v.u;}
function _cacheSet(k,u){try{if(_urlCache.size>200)_urlCache.clear();_urlCache.set(k,{u,t:Date.now()});}catch(e){}}
window._urlCache=_urlCache;

function getCoverUrl(path){
  if(!path||String(path)==='null'||String(path)==='undefined')return'icon.svg';
  const p=String(path).trim();if(p.startsWith('http'))return p;if(p.startsWith('icon.svg'))return'icon.svg';
  let clean=p.replace(/^covers\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const c=getSB();if(!c)return'icon.svg';
  try{const{data}=c.storage.from('covers').getPublicUrl(clean);return data?.publicUrl||'icon.svg';}catch(e){return'icon.svg';}
}
window.getCoverUrl=getCoverUrl;
async function getCoverDisplayUrl(path,expires){
  if(!path||String(path)==='null'||String(path)==='undefined')return'icon.svg';
  const p=String(path).trim();if(p.startsWith('http'))return p;if(p.startsWith('icon.svg'))return'icon.svg';
  const c=getSB();if(!c)return'icon.svg';
  let clean=p.replace(/^covers\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const ck='cover:'+clean,hit=_cacheGet(ck);if(hit)return hit;
  try{const{data,error}=await c.storage.from('covers').createSignedUrl(clean,expires||3600);if(!error&&data?.signedUrl){_cacheSet(ck,data.signedUrl);return data.signedUrl;}}catch(e){}
  return getCoverUrl(path);
}
window.getCoverDisplayUrl=getCoverDisplayUrl; window.getCoverSignedUrl=getCoverDisplayUrl;

async function getSongStreamUrl(path,expires){
  if(!path)return null;if(String(path).startsWith('http'))return path;
  const c=getSB();if(!c)return null;
  let clean=String(path).replace(/^songs\//,'').replace(/^audio\//,'').replace(/^\//,'');
  const ck='song:'+clean,hit=_cacheGet(ck);if(hit)return hit;
  try{const{data,error}=await c.storage.from('songs').createSignedUrl(clean,expires||3600);if(error)throw error;if(data?.signedUrl){_cacheSet(ck,data.signedUrl);return data.signedUrl;}return null;}
  catch(e){try{const{data}=c.storage.from('songs').getPublicUrl(clean);if(data?.publicUrl){_cacheSet(ck,data.publicUrl);return data.publicUrl;}}catch(e2){}console.log("Stream URL error",e.message);return null;}
}
window.getSongStreamUrl=getSongStreamUrl;

let _userCache=null,_userCacheTime=0;
async function getCurrentUser(){
  if(_userCache&&Date.now()-_userCacheTime<30000)return _userCache;
  const c=getSB();if(!c)return null;
  try{const{data}=await c.auth.getUser();_userCache=data?.user||null;_userCacheTime=Date.now();return _userCache;}
  catch(e){return null;}
}
window.getCurrentUser=getCurrentUser;
function clearUserCache(){_userCache=null;_userCacheTime=0;}
window.clearUserCache=clearUserCache;

async function ensureProfile(user,extra){
  if(!user)return null;const c=getSB();if(!c)return null;
  try{
    const{data}=await c.from('profiles').select('id').eq('id',user.id).maybeSingle();if(data)return data;
    const payload={id:user.id,email:user.email||'',full_name:(extra&&extra.full_name)||user.user_metadata?.full_name||'',display_name:(extra&&extra.display_name)||user.user_metadata?.display_name||'',username:(extra&&extra.username)||'',phone:(extra&&extra.phone)||'',grind_balance:0,created_at:new Date().toISOString()};
    const{data:ins,error}=await c.from('profiles').insert(payload).select('id').maybeSingle();
    if(error)console.log('ensureProfile',error.message);return ins||payload;
  }catch(e){return null;}
}
window.ensureProfile=ensureProfile;

async function signUpUser(opts){
  const c=getSB();if(!c)return{error:{message:'Still connecting... reload'}};
  const email=String(opts.email||'').trim().toLowerCase(),password=String(opts.password||'');
  if(!email.includes('@'))return{error:{message:'Enter a valid email'}};
  if(password.length<6)return{error:{message:'Password must be 6+ characters'}};
  const{data,error}=await c.auth.signUp({email,password,options:{data:{full_name:opts.full_name||'',display_name:opts.full_name||'',username:opts.username||''}}});
  if(error)return{error};if(data?.user)await ensureProfile(data.user,opts);clearUserCache();return{data};
}
window.signUpUser=signUpUser;
async function loginUser(email,password){
  const c=getSB();if(!c)return{error:{message:'Still connecting... reload'}};
  const{data,error}=await c.auth.signInWithPassword({email:String(email||'').trim().toLowerCase(),password:String(password||'')});
  if(error)return{error};if(data?.user)await ensureProfile(data.user,null);clearUserCache();return{data};
}
window.loginUser=loginUser;
async function logoutUser(){try{const c=getSB();if(c)await c.auth.signOut();}catch(e){}clearUserCache();location.href='index.html';}
window.logoutUser=logoutUser;
async function requireLogin(){
  for(let i=0;i<5;i++){if(getSB())break;await new Promise(r=>setTimeout(r,300));}
  const u=await getCurrentUser();
  if(!u){alert("Please login first - Sign up is FREE");location.href='account.html?mode=login';return null;}
  await ensureProfile(u,null);return u;
}
window.requireLogin=requireLogin;
async function getMyBalance(){return 0;}
window.getMyBalance=getMyBalance;
async function hasBoughtSong(userId,songId){
  const c=getSB();if(!c)return false;
  const{data}=await c.from('purchases').select('id').eq('fan_id',userId).eq('song_id',songId).eq('status','approved').maybeSingle();
  return!!data;
}
window.hasBoughtSong=hasBoughtSong;

async function getArtistEarnings(artistId){
  const c=getSB();if(!c)return{earnedM:0,paidM:0,pendingM:0,availableM:0};
  try{
    let ids=[];
    for(const col of['user_id','artist_id']){const{data}=await c.from('songs').select('id').eq(col,artistId);(data||[]).forEach(s=>{if(!ids.includes(s.id))ids.push(s.id);});}
    let earnedM=0;
    if(ids.length){const{data:buys}=await c.from('purchases').select('price_grind,price').in('song_id',ids).eq('status','approved');(buys||[]).forEach(b=>earnedM+=Number(b.price_grind??b.price??0)*10*0.63);}
    let paidM=0,pendingM=0,seen=new Set();
    for(const col of['user_id','fan_id']){
      const{data:w}=await c.from('withdrawals').select('*').eq(col,artistId);
      (w||[]).forEach(x=>{if(seen.has(String(x.id)))return;seen.add(String(x.id));const amt=Number(x.amount_maloti??x.amount??(x.amount_grind||0)*10??0);const st=String(x.status||'').toLowerCase();if(st==='approved')paidM+=amt;if(st==='pending')pendingM+=amt;});
    }
    return{earnedM:+earnedM.toFixed(2),paidM:+paidM.toFixed(2),pendingM:+pendingM.toFixed(2),availableM:Math.max(0,+(earnedM-paidM-pendingM).toFixed(2))};
  }catch(e){return{earnedM:0,paidM:0,pendingM:0,availableM:0};}
}
window.getArtistEarnings=getArtistEarnings;

async function buySongCore(songId,price,method){
  const c=getSB();if(!c){alert("Reload page");return;}
  const{data:song}=await c.from("songs").select("id,title,price_grind,price_maloti").eq("id",songId).single();
  if(!song){alert("Song not found");return;}
  if(typeof window.buyWithGrindPay==='function')return window.buyWithGrindPay(song,method);
  if(typeof buySong==='function')return buySong(songId,price);
  alert("Payment loading... reload page");
}
window.buySongCore=buySongCore;

function shareSongLink(id,title,artist){
  if(isRemovedSong(id)){alert('❌ This song was removed.');return;}
  const base=location.origin+location.pathname.replace(/[^\/]*$/,'');
  const url=base+"index.html?song="+id;
  const text="Listen to "+title+" by "+artist+" on Marotholi Les-Pot: "+url;
  if(navigator.share)navigator.share({title,text,url}).catch(()=>{});
  else{try{navigator.clipboard.writeText(url);alert("Link copied! "+url);}catch(e){alert(url);}}
}
window.shareSongLink=shareSongLink;
async function fetchAllSongs(){
  const c=getSB();if(!c)return[];
  const{data,error}=await c.from('songs').select('*').order('created_at',{ascending:false});
  if(error)throw error;return(data||[]).filter(s=>!isRemovedSong(s.id));
}
window.fetchAllSongs=fetchAllSongs;

document.addEventListener('DOMContentLoaded',()=>initSB());
if(window.supabase)initSB();
let _sbRetry=0;const _sbTimer=setInterval(()=>{if(window.sb||_sbRetry>10){clearInterval(_sbTimer);return;}_sbRetry++;initSB();},500);
