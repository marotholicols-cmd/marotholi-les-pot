// @ts-nocheck
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.44.4";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!;
const BRIDGE_SECRET = Deno.env.get("SMS_BRIDGE_SECRET")!;
const MERCHANT_CODE = Deno.env.get("ECOCASH_MERCHANT_CODE")!;
const ALLOWED = ["https://marotholigrinders.com", "http://localhost:5173", "http://localhost:3000", "http://localhost:8000", "http://127.0.0.1:8000"];
const MIN_WITHDRAWAL = 35;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
function cors(o: string | null) {
  const allow = o && ALLOWED.includes(o) ? o : ALLOWED[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bridge-secret", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Content-Type": "application/json" };
}
function j(body: unknown, s = 200, o: string | null = null) { return new Response(JSON.stringify(body), { status: s, headers: cors(o) }); }
function norm(p: string) { const d = String(p || "").replace(/\D/g, ""); if (d.startsWith("266")) return d; if (d.startsWith("0")) return "266" + d.slice(1); if (d.length === 8) return "266" + d; return d; }
function validPhone(p: string) { return /^266[256]\d{7}$/.test(norm(p)); }
function genRef() { return "LES" + Math.floor(100000 + Math.random() * 900000).toString(); }
async function sendEmail(to: string, subject: string, html: string) {
  try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: "LES-POT <noreply@marotholigrinders.com>", to, subject, html }) }); } catch (e) { console.error("Resend fail", e); }
}
const hits = new Map<string, { c: number; t: number }>();
function limited(ip: string) { const n = Date.now(); const h = hits.get(ip); if (!h || n - h.t > 60000) { hits.set(ip, { c: 1, t: n }); return false; } h.c++; return h.c > 30; }
serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  const path = new URL(req.url).pathname;
  if ((path.endsWith("/create-order") || path.endsWith("/grindpay") || path.endsWith("/grindpay/")) && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!auth) return j({ error: "Unauthorized" }, 401, origin);
    const { data: { user } } = await admin.auth.getUser(auth);
    if (!user) return j({ error: "Invalid session" }, 401, origin);
    let b: any = {}; try { b = await req.json(); } catch { return j({ error: "Invalid JSON" }, 400, origin); }
    const songId = String(b.song_id || "");
    const payer = norm(String(b.payer_phone || b.phone_number || ""));
    if (!songId) return j({ error: "song_id required" }, 400, origin);
    if (!validPhone(payer)) return j({ error: "Invalid sending number. Enter sending number / Merchant again." }, 400, origin);
    const { data: song } = await admin.from("songs").select("id,title,price_grind,price_maloti,artist_id").eq("id", songId).single();
    if (!song) return j({ error: "Song not found" }, 404, origin);
    const amount = Number(song.price_maloti ?? (Number(song.price_grind || 0) * 10));
    if (!amount || amount <= 0) return j({ error: "Invalid song price" }, 400, origin);
    const now = new Date(); const exp = new Date(now.getTime() + 15 * 60 * 1000);
    await admin.from("orders").update({ status: "expired" }).eq("user_id", user.id).eq("status", "pending").lt("expires_at", now.toISOString());
    let order = null;
    for (let i = 0; i < 5; i++) {
      const { data, error } = await admin.from("orders").insert({ order_ref: genRef(), user_id: user.id, song_id: songId, payer_phone: payer, amount_lsl: amount, provider: "ecocash", status: "pending", expires_at: exp.toISOString() }).select().single();
      if (!error) { order = data; break; }
      console.error("ORDER INSERT FAIL:", error.message, error.code, error.details);
      if (!String(error.message).includes("duplicate") && !String(error.message).includes("unique")) return j({ error: "Could not create order: " + error.message + " | code:" + error.code }, 500, origin);
    }
    if (!order) return j({ error: "Retry - could not generate code" }, 500, origin);
    return j({ ok: true, order_id: order.id, order_ref: order.order_ref, reference: order.order_ref, amount_lsl: order.amount_lsl, merchant_code: MERCHANT_CODE, merchant: MERCHANT_CODE, expires_at: order.expires_at, song_title: song.title }, 201, origin);
  }
  if (path.endsWith("/check-status") && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(auth || "");
    if (!user) return j({ error: "Unauthorized" }, 401, origin);
    const { order_id } = await req.json().catch(() => ({}));
    const { data } = await admin.from("orders").select("id,status,order_ref,amount_lsl,expires_at").eq("id", order_id).eq("user_id", user.id).single();
    if (!data) return j({ error: "Not found" }, 404, origin);
    return j(data, 200, origin);
  }
  if (path.endsWith("/sms-webhook") && req.method === "POST") {
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    if (limited(ip)) return j({ error: "Rate limited" }, 429, origin);
    if (req.headers.get("X-Bridge-Secret") !== BRIDGE_SECRET) return j({ error: "Unauthorized" }, 401, origin);
    let p: any = {}; try { p = await req.json(); } catch { return j({ error: "Invalid JSON" }, 400, origin); }
    const sender = String(p.sender || "").toUpperCase();
    const msg = String(p.message || "");
    const { data: log } = await admin.from("sms_audit_logs").insert({ sender, message: msg, parse_status: "received" }).select().single();
    const logId = log?.id;
    if (!sender.includes("ECOCASH") && !sender.includes("ECONET")) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "ignored" }).eq("id", logId); return j({ status: "ignored" }, 200, origin); }
    const txM = msg.match(/(?:Ref|Receipt|ID|Txn|Trans)[:.\s#-]*([A-Z0-9.]{6,20})/i);
    const amtM = msg.match(/(?:M|LSL)\s*(\d+(?:\.\d{1,2})?)/i);
    const refM = msg.toUpperCase().match(/\b(LES\d{6})\b/);
    const phM = msg.match(/\b((?:266)?[256]\d{7})\b/);
    if (!txM || !amtM) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "unparseable" }).eq("id", logId); return j({ status: "unparseable_sms" }, 200, origin); }
    const txId = txM[1].toUpperCase(); const amt = parseFloat(amtM[1]); const ref = refM?.[1] || null; const smsPhone = phM ? norm(phM[1]) : null;
    const { data: dup } = await admin.from("orders").select("id").eq("tx_id", txId).maybeSingle();
    if (dup) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "duplicate_tx" }).eq("id", logId); return j({ status: "duplicate_tx" }, 200, origin); }
    const nowIso = new Date().toISOString();
    let cands: any[] = [];
    if (ref) { const { data } = await admin.from("orders").select("*").eq("status", "pending").eq("order_ref", ref).eq("amount_lsl", amt).gte("expires_at", nowIso); cands = data || []; }
    if (cands.length === 0 && smsPhone) { const { data } = await admin.from("orders").select("*").eq("status", "pending").eq("payer_phone", smsPhone).eq("amount_lsl", amt).gte("expires_at", nowIso).order("created_at", { ascending: false }).limit(2); cands = data || []; }
    if (cands.length === 0) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "no_match" }).eq("id", logId); return j({ status: "no_matching_order" }, 200, origin); }
    if (cands.length > 1) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "ambiguous" }).eq("id", logId); return j({ status: "ambiguous" }, 200, origin); }
    const order = cands[0];
    const { data: paid, error: pe } = await admin.from("orders").update({ status: "paid", tx_id: txId, raw_sms: msg, paid_at: nowIso }).eq("id", order.id).eq("status", "pending").select().single();
    if (pe || !paid) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "already_processed" }).eq("id", logId); return j({ status: "already_processed" }, 200, origin); }
    await admin.from("user_library").upsert({ user_id: order.user_id, song_id: order.song_id, order_id: order.id }, { onConflict: "user_id,song_id" });
    const gross = Number(order.amount_lsl);
    const aShare = Math.round(gross * 0.63 * 100) / 100;
    const pShare = Math.round(gross * 0.23 * 100) / 100;
    const fShare = Math.round((gross - aShare - pShare) * 100) / 100;
    const { data: songRow } = await admin.from("songs").select("title,artist_id").eq("id", order.song_id).single();
    if (songRow?.artist_id) await admin.from("artist_earnings").insert({ artist_id: songRow.artist_id, song_id: order.song_id, order_id: order.id, gross_lsl: gross, artist_share: aShare, platform_share: pShare, fees_share: fShare, status: "available" });
    if (logId) await admin.from("sms_audit_logs").update({ parse_status: "matched", matched_order_id: order.id }).eq("id", logId);
    try {
      const { data: buyer } = await admin.auth.admin.getUserById(order.user_id);
      if (buyer?.user?.email) await sendEmail(buyer.user.email, `Receipt ${order.order_ref}`, `<h2>LES-POT Receipt</h2><p>Song: <b>${songRow?.title || "Song"}</b></p><p>Amount: M${gross.toFixed(2)} LSL</p><p>Method: EcoCash</p><p>Order: ${order.order_ref}</p><p>Tx: ${txId}</p><p>Date: ${nowIso}</p><p>Your song is now in your library.</p>`);
      if (songRow?.artist_id) {
        const { data: artist } = await admin.auth.admin.getUserById(songRow.artist_id);
        const { data: earns } = await admin.from("artist_earnings").select("artist_share").eq("artist_id", songRow.artist_id).eq("status", "available");
        const total = (earns || []).reduce((s: number, e: any) => s + Number(e.artist_share), 0);
        if (artist?.user?.email) await sendEmail(artist.user.email, "Your song was bought!", `<h2>Your song was bought!</h2><p>Song: <b>${songRow.title}</b></p><p>Sale: M${gross.toFixed(2)}</p><p>Your 63%: <b>+M${aShare.toFixed(2)}</b></p><p>Split: 63% Artist / 23% Platform / 14% Fees</p><p>Ref: ${order.order_ref} | Tx: ${txId}</p><p>Available NOW: M${total.toFixed(2)}</p><p>Min withdrawal: M35.00 — Payout: Friday</p>`);
      }
    } catch (e) { console.error(e); }
    return j({ status: "unlocked", order_ref: order.order_ref }, 200, origin);
  }
  if (path.endsWith("/request-withdrawal") && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(auth || "");
    if (!user) return j({ error: "Unauthorized" }, 401, origin);
    const { phone_econet } = await req.json().catch(() => ({}));
    if (!validPhone(phone_econet || "")) return j({ error: "Valid EcoCash phone required" }, 400, origin);
    const { data: rows } = await admin.from("artist_earnings").select("artist_share").eq("artist_id", user.id).eq("status", "available");
    const avail = (rows || []).reduce((s: number, r: any) => s + Number(r.artist_share), 0);
    if (avail < MIN_WITHDRAWAL) return j({ error: `Minimum M35 required. Available: M${avail.toFixed(2)}` }, 400, origin);
    const { data: pend } = await admin.from("withdrawal_requests").select("id").eq("artist_id", user.id).in("status", ["requested", "approved", "processing"]).maybeSingle();
    if (pend) return j({ error: "You already have a pending withdrawal" }, 400, origin);
    const { data: wd } = await admin.from("withdrawal_requests").insert({ artist_id: user.id, amount_lsl: Math.round(avail * 100) / 100, phone_econet: norm(phone_econet), status: "requested" }).select().single();
    await admin.from("artist_earnings").update({ status: "pending_payout" }).eq("artist_id", user.id).eq("status", "available");
    return j({ success: true, withdrawal: wd }, 201, origin);
  }
  return j({ error: "Not found" }, 404, origin);
});// @ts-nocheck
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.44.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!;
const BRIDGE_SECRET = Deno.env.get("SMS_BRIDGE_SECRET")!;
const MERCHANT_CODE = Deno.env.get("ECOCASH_MERCHANT_CODE") || "128235";
const MERCHANT_NAME = "Marotholi Lespot MSU";
const FLW_SECRET = Deno.env.get("FLUTTERWAVE_SECRET_HASH") || "";

const ALLOWED = ["https://marotholigrinders.com", "http://localhost:5173", "http://localhost:3000", "http://localhost:8000", "http://127.0.0.1:8000"];
const MIN_WITHDRAWAL = 35;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

function cors(o: string | null) {
  const allow = o && ALLOWED.includes(o) ? o : ALLOWED[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-bridge-secret, verif-hash", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Content-Type": "application/json" };
}
function j(body: unknown, s = 200, o: string | null = null) { return new Response(JSON.stringify(body), { status: s, headers: cors(o) }); }
function norm(p: string) { const d = String(p || "").replace(/\D/g, ""); if (d.startsWith("266")) return d; if (d.startsWith("0")) return "266" + d.slice(1); if (d.length === 8) return "266" + d; return d; }
function validPhone(p: string) { return /^266[256]\d{7}$/.test(norm(p)); }
function genRef() { return "LES" + Math.floor(100000 + Math.random() * 900000).toString(); }

async function sendEmail(to: string, subject: string, html: string) {
  try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: "LES-POT <noreply@marotholigrinders.com>", to, subject, html }) }); } catch (e) { console.error("Resend fail", e); }
}

const hits = new Map<string, { c: number; t: number }>();
function limited(ip: string) { const n = Date.now(); const h = hits.get(ip); if (!h || n - h.t > 60000) { hits.set(ip, { c: 1, t: n }); return false; } h.c++; return h.c > 30; }

// Shared unlock logic - used by SMS + Flutterwave
async function unlockOrder(order: any, txId: string, rawMsg: string) {
  const nowIso = new Date().toISOString();
  const { data: paid, error: pe } = await admin.from("orders").update({ status: "paid", tx_id: txId, raw_sms: rawMsg, paid_at: nowIso }).eq("id", order.id).eq("status", "pending").select().single();
  if (pe || !paid) return null;
  await admin.from("user_library").upsert({ user_id: order.user_id, song_id: order.song_id, order_id: order.id }, { onConflict: "user_id,song_id" });
  const gross = Number(order.amount_lsl);
  const aShare = Math.round(gross * 0.63 * 100) / 100;
  const pShare = Math.round(gross * 0.23 * 100) / 100;
  const fShare = Math.round((gross - aShare - pShare) * 100) / 100;
  const { data: songRow } = await admin.from("songs").select("title,artist_id").eq("id", order.song_id).single();
  if (songRow?.artist_id) await admin.from("artist_earnings").insert({ artist_id: songRow.artist_id, song_id: order.song_id, order_id: order.id, gross_lsl: gross, artist_share: aShare, platform_share: pShare, fees_share: fShare, status: "available" });
  try {
    const { data: buyer } = await admin.auth.admin.getUserById(order.user_id);
    if (buyer?.user?.email) await sendEmail(buyer.user.email, `Receipt ${order.order_ref}`, `<h2>LES-POT Receipt</h2><p>Song: <b>${songRow?.title || "Song"}</b></p><p>Amount: M${gross.toFixed(2)} LSL</p><p>Method: EcoCash</p><p>Order: ${order.order_ref}</p><p>Tx: ${txId}</p><p>Date: ${nowIso}</p><p>Your song is now in your library.</p>`);
    if (songRow?.artist_id) {
      const { data: artist } = await admin.auth.admin.getUserById(songRow.artist_id);
      const { data: earns } = await admin.from("artist_earnings").select("artist_share").eq("artist_id", songRow.artist_id).eq("status", "available");
      const total = (earns || []).reduce((s: number, e: any) => s + Number(e.artist_share), 0);
      if (artist?.user?.email) await sendEmail(artist.user.email, "Your song was bought!", `<h2>Your song was bought!</h2><p>Song: <b>${songRow.title}</b></p><p>Sale: M${gross.toFixed(2)}</p><p>Your 63%: <b>+M${aShare.toFixed(2)}</b></p><p>Split: 63% Artist / 23% Platform / 14% Fees</p><p>Ref: ${order.order_ref} | Tx: ${txId}</p><p>Available NOW: M${total.toFixed(2)}</p><p>Min withdrawal: M35.00 — Payout: Friday</p>`);
    }
  } catch (e) { console.error(e); }
  return paid;
}

serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  const path = new URL(req.url).pathname;

  // --- CREATE ORDER - YOUR OWN API HOOK ---
  if ((path.endsWith("/create-order") || path.endsWith("/grindpay") || path.endsWith("/grindpay/")) && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!auth) return j({ error: "Unauthorized" }, 401, origin);
    const { data: { user } } = await admin.auth.getUser(auth);
    if (!user) return j({ error: "Invalid session" }, 401, origin);
    let b: any = {}; try { b = await req.json(); } catch { return j({ error: "Invalid JSON" }, 400, origin); }
    const songId = String(b.song_id || "");
    const payer = norm(String(b.payer_phone || b.phone_number || ""));
    if (!songId) return j({ error: "song_id required" }, 400, origin);
    if (!validPhone(payer)) return j({ error: "Invalid sending number. Enter sending number / Merchant again." }, 400, origin);
    const { data: song } = await admin.from("songs").select("id,title,price_maloti,artist_id").eq("id", songId).single();
    if (!song) return j({ error: "Song not found" }, 404, origin);
    const amount = Number(song.price_maloti);
    if (!amount || amount <= 0) return j({ error: "Invalid song price" }, 400, origin);
    const now = new Date(); const exp = new Date(now.getTime() + 15 * 60 * 1000);
    await admin.from("orders").update({ status: "expired" }).eq("user_id", user.id).eq("status", "pending").lt("expires_at", now.toISOString());
    let order = null;
    for (let i = 0; i < 5; i++) {
      const { data, error } = await admin.from("orders").insert({ order_ref: genRef(), user_id: user.id, song_id: songId, payer_phone: payer, amount_lsl: amount, provider: "ecocash", status: "pending", expires_at: exp.toISOString() }).select().single();
      if (!error) { order = data; break; }
      console.error("ORDER INSERT FAIL:", error.message, error.code, error.details);
      if (!String(error.message).includes("duplicate") && !String(error.message).includes("unique")) return j({ error: "Could not create order: " + error.message + " | code:" + error.code }, 500, origin);
    }
    if (!order) return j({ error: "Retry - could not generate code" }, 500, origin);
    // FIX 1: Build USSD here, frontend just uses it - no guessing
    const amount_cents = Math.round(amount * 10);
    const ussd = `*199*1*${MERCHANT_CODE}*${amount_cents}*${order.order_ref}#`;
    const manual_steps = `Dial *199# > 4 Pay Merchant > 1 Pay Merchant > ${MERCHANT_CODE} (${MERCHANT_NAME}) > Amount M${amount.toFixed(2)} > Ref ${order.order_ref}`;
    return j({ ok: true, order_id: order.id, order_ref: order.order_ref, reference: order.order_ref, amount_lsl: order.amount_lsl, merchant_code: MERCHANT_CODE, merchant: MERCHANT_CODE, merchant_name: MERCHANT_NAME, ussd, manual_steps, expires_at: order.expires_at, song_title: song.title }, 201, origin);
  }

  // --- CHECK STATUS - YOUR OWN POLLING HOOK ---
  if (path.endsWith("/check-status") && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(auth || "");
    if (!user) return j({ error: "Unauthorized" }, 401, origin);
    const { order_id } = await req.json().catch(() => ({}));
    const { data } = await admin.from("orders").select("id,status,order_ref,amount_lsl,expires_at").eq("id", order_id).eq("user_id", user.id).single();
    if (!data) return j({ error: "Not found" }, 404, origin);
    return j(data, 200, origin);
  }

  // --- SMS WEBHOOK - YOUR OWN WEBHOOK ---
  if (path.endsWith("/sms-webhook") && req.method === "POST") {
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    if (limited(ip)) return j({ error: "Rate limited" }, 429, origin);
    if (req.headers.get("X-Bridge-Secret") !== BRIDGE_SECRET) return j({ error: "Unauthorized" }, 401, origin);
    let p: any = {}; try { p = await req.json(); } catch { return j({ error: "Invalid JSON" }, 400, origin); }
    const sender = String(p.sender || "").toUpperCase();
    const msg = String(p.message || "");
    const { data: log } = await admin.from("sms_audit_logs").insert({ sender, message: msg, parse_status: "received" }).select().single();
    const logId = log?.id;
    if (!sender.includes("ECOCASH") && !sender.includes("ECONET")) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "ignored" }).eq("id", logId); return j({ status: "ignored" }, 200, origin); }
    // FIX 2: Merchant SMS format - "You have received M1.00 from 266..."
    const amtM = msg.match(/received\s+M\s*(\d+(?:\.\d{1,2})?)/i) || msg.match(/(?:M|LSL)\s*(\d+(?:\.\d{1,2})?)/i);
    const refM = msg.toUpperCase().match(/\b(LES\d{6})\b/);
    const txM = msg.match(/(?:Ref|Receipt|ID|Txn|Trans)[:.\s#-]*([A-Z0-9.\-]{6,20})/i);
    const phM = msg.match(/\b((?:266)?[256]\d{7})\b/);
    if (!amtM) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "unparseable" }).eq("id", logId); return j({ status: "unparseable_sms" }, 200, origin); }
    const txId = (txM?.[1] || refM?.[1] || `SMS-${Date.now()}`).toUpperCase();
    const amt = parseFloat(amtM[1]); const ref = refM?.[1] || null; const smsPhone = phM ? norm(phM[1]) : null;
    const { data: dup } = await admin.from("orders").select("id").eq("tx_id", txId).maybeSingle();
    if (dup && !txId.startsWith("SMS-")) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "duplicate_tx" }).eq("id", logId); return j({ status: "duplicate_tx" }, 200, origin); }
    const nowIso = new Date().toISOString();
    let cands: any[] = [];
    if (ref) { const { data } = await admin.from("orders").select("*").eq("status", "pending").eq("order_ref", ref).eq("amount_lsl", amt).gte("expires_at", nowIso); cands = data || []; }
    if (cands.length === 0 && smsPhone) { const { data } = await admin.from("orders").select("*").eq("status", "pending").eq("payer_phone", smsPhone).eq("amount_lsl", amt).gte("expires_at", nowIso).order("created_at", { ascending: false }).limit(2); cands = data || []; }
    if (cands.length === 0) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "no_match" }).eq("id", logId); return j({ status: "no_matching_order" }, 200, origin); }
    if (cands.length > 1) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "ambiguous" }).eq("id", logId); return j({ status: "ambiguous" }, 200, origin); }
    const order = cands[0];
    const paid = await unlockOrder(order, txId, msg);
    if (!paid) { if (logId) await admin.from("sms_audit_logs").update({ parse_status: "already_processed" }).eq("id", logId); return j({ status: "already_processed" }, 200, origin); }
    if (logId) await admin.from("sms_audit_logs").update({ parse_status: "matched", matched_order_id: order.id }).eq("id", logId);
    return j({ status: "unlocked", order_ref: order.order_ref }, 200, origin);
  }

  // --- FLUTTERWAVE WEBHOOK - YOUR OWN HOOK FOR AUTOMATIC PAYMENTS (no manual USSD) ---
  if (path.endsWith("/flutterwave-webhook") && req.method === "POST") {
    if (FLW_SECRET && req.headers.get("verif-hash") !== FLW_SECRET) return j({ error: "Unauthorized" }, 401, origin);
    let p: any = {}; try { p = await req.json(); } catch { return j({ error: "Invalid JSON" }, 400, origin); }
    const data = p.data || p;
    const txRef = String(data.tx_ref || data.txRef || "");
    const status = String(data.status || "").toLowerCase();
    const flwTxId = String(data.id || data.transaction_id || "");
    if (status !== "successful") return j({ status: "ignored_not_successful" }, 200, origin);
    const { data: order } = await admin.from("orders").select("*").eq("order_ref", txRef).eq("status", "pending").single();
    if (!order) return j({ status: "no_matching_order" }, 200, origin);
    const paid = await unlockOrder(order, `FLW-${flwTxId}`, JSON.stringify(p).slice(0, 2000));
    if (!paid) return j({ status: "already_processed" }, 200, origin);
    return j({ status: "unlocked", order_ref: order.order_ref }, 200, origin);
  }

  // --- REQUEST WITHDRAWAL ---
  if (path.endsWith("/request-withdrawal") && req.method === "POST") {
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(auth || "");
    if (!user) return j({ error: "Unauthorized" }, 401, origin);
    const { phone_econet } = await req.json().catch(() => ({}));
    if (!validPhone(phone_econet || "")) return j({ error: "Valid EcoCash phone required" }, 400, origin);
    const { data: rows } = await admin.from("artist_earnings").select("artist_share").eq("artist_id", user.id).eq("status", "available");
    const avail = (rows || []).reduce((s: number, r: any) => s + Number(r.artist_share), 0);
    if (avail < MIN_WITHDRAWAL) return j({ error: `Minimum M35 required. Available: M${avail.toFixed(2)}` }, 400, origin);
    const { data: pend } = await admin.from("withdrawal_requests").select("id").eq("artist_id", user.id).in("status", ["requested", "approved", "processing"]).maybeSingle();
    if (pend) return j({ error: "You already have a pending withdrawal" }, 400, origin);
    const { data: wd } = await admin.from("withdrawal_requests").insert({ artist_id: user.id, amount_lsl: Math.round(avail * 100) / 100, phone_econet: norm(phone_econet), status: "requested" }).select().single();
    await admin.from("artist_earnings").update({ status: "pending_payout" }).eq("artist_id", user.id).eq("status", "available");
    return j({ success: true, withdrawal: wd }, 201, origin);
  }
  return j({ error: "Not found" }, 404, origin);
});