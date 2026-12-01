// Marotholi Les-Pot - Service Worker v3 - DO NOT CACHE MONEY PAGES
// NEVER cache: account, wallet, deposit, withdraw, admin, auth, artist, upload, library, index, discover, songs, supabase
// Only cache: icon + manifest + css so app opens fast but always fresh
const CACHE = 'lespot-v3';
const SHELL = ['icon.svg','style.css','manifest.json'];
self.addEventListener('install', function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).catch(function(){}));
  self.skipWaiting();
});
self.addEventListener('activate', function(e) {
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.map(function(k){ if(k !== CACHE) return caches.delete(k); }));
  }));
  self.clients.claim();
});
self.addEventListener('fetch', function(e) {
  // Only handle GET - POST / PUT / DELETE must go straight to network
  if(e.request.method !== 'GET') return;
  const url = e.request.url;
  // NEVER cache Supabase or Storage - songs, covers, proofs, balances must be fresh
  if(url.includes('supabase.co')) return;
  if(url.includes('/storage/')) return;
  // NEVER cache any HTML page - all pages show live balance / songs / sales
  // This includes: index, discover, library, upload, artist, account, wallet, deposit, withdraw, admin, auth
  if(url.endsWith('.html') || url.includes('.html?') || url.includes('.html#')) {
    e.respondWith(fetch(e.request).catch(function(){ return caches.match(e.request); }));
    return;
  }
  // NEVER cache JS - app.js / player.js change every fix, old JS = old bugs
  if(url.endsWith('.js')) {
    e.respondWith(fetch(e.request).catch(function(){ return caches.match(e.request); }));
    return;
  }
  // Static assets only: icon, css, manifest, splash - cache first, network fallback
  // Everything else: network first, cache fallback
  e.respondWith(fetch(e.request).then(function(res){
    // Only cache successful, same-origin static files
    try{
      if(res && res.status === 200 && new URL(url).origin === self.location.origin){
        const clone = res.clone();
        caches.open(CACHE).then(function(c){ c.put(e.request, clone); }).catch(function(){});
      }
    }catch(err){}
    return res;
  }).catch(function(){ return caches.match(e.request); }));
});