// grindpay.js - helper only, buySong lives in index.html - DO NOT define buySong here
// Marotholi Les-Pot - EcoCash + M-Pesa - v2
window.GRINDPAY_URL = "https://mmkxiniybctmgoozaecp.supabase.co/functions/v1/grindpay";
window.MERCHANT_CODE = "128235";
window.MPESA_TILL = "656877";

window.getGrindpayToken = async function(){
  try{
    const sb = window.sb || (typeof getSB==='function' ? getSB() : null);
    if(sb && sb.auth && sb.auth.getSession){
      const r = await sb.auth.getSession();
      if(r.data && r.data.session && r.data.session.access_token) return r.data.session.access_token;
    }
  }catch(e){}
  try{
    for(const k of Object.keys(localStorage)){
      if(k.indexOf('supabase')!==-1 && k.indexOf('auth-token')!==-1){
        const v = JSON.parse(localStorage.getItem(k));
        if(v && v.access_token) return v.access_token;
      }
    }
  }catch(e){}
  return "";
};

window.copyGrindText = function(t, btn){
  try{
    if(navigator.clipboard) navigator.clipboard.writeText(t);
    else{const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();}
  }catch(e){}
  if(btn){btn.textContent='Copied!';setTimeout(function(){btn.textContent='Copy';},1200);}
};

window.createGrindOrder = async function(songId, phone, method){
  const token = await window.getGrindpayToken();
  if(!token) throw new Error('Please login again.');
  const clean = String(phone||'').replace(/\D/g,'').replace(/^266/,'');
  if(!/^[0-9]{8}$/.test(clean)) throw new Error('Enter valid 8-digit Lesotho number, e.g. 58123456');
  const r = await fetch(window.GRINDPAY_URL + '/create-order', {
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body: JSON.stringify({song_id:songId, payer_phone:clean, payment_method:method||'ecocash'})
  });
  const data = await r.json().catch(function(){return{};});
  if(!r.ok) throw new Error(data.error || 'Could not create order');
  return data;
};

window.checkGrindOrder = async function(orderId){
  const token = await window.getGrindpayToken();
  const r = await fetch(window.GRINDPAY_URL + '/check-status', {
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body: JSON.stringify({order_id:orderId})
  });
  return await r.json().catch(function(){return{};});
};

// Used by app.js buySongCore - NOT buySong, safe here
window.buyWithGrindPay = async function(song, method){
  if(typeof buySong === 'function'){
    const price = Number(song.price_grind || (song.price_maloti ? song.price_maloti/10 : 0.5));
    return buySong(song.id, price);
  }
  alert('Payment loading... go to Home and tap Buy');
};

window.payDialLink = function(method, amount, ref){
  if(method === 'mpesa'){
    // M-Pesa Lesotho: *111# then Pay Merchant 656877
    return 'tel:' + encodeURIComponent('*111#');
  }
  // EcoCash direct: *199*4*1*128235*AMOUNT*REF#
  const ussd = '*199*4*1*128235*' + String(Number(amount)) + '*' + ref + '#';
  return 'tel:' + encodeURIComponent(ussd);
};
