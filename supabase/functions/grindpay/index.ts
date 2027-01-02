// @ts-nocheck
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.44.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") || "";
const BRIDGE_SECRET = Deno.env.get("SMS_BRIDGE_SECRET") || "";
const MERCHANT_CODE = Deno.env.get("ECOCASH_MERCHANT_CODE") || "128235";
const MERCHANT_NAME = Deno.env.get("ECOCASH_MERCHANT_NAME") || "Marotholi Lespot MSU";
const MPESA_TILL = Deno.env.get("MPESA_TILL") || "656877";
const FLW_SECRET = Deno.env.get("FLUTTERWAVE_SECRET_HASH") || "";
const MIN_WITHDRAWAL = 35;
const ALLOWED = [
  "https://marotholigrinders.com",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function cors(origin: string | null) {
  const allow = origin && ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-bridge-secret, verif-hash",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
}

function json(body: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(body), { status, headers: cors(origin) });
}

function normalizePhone(phone: string) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("266")) return digits;
  if (digits.startsWith("0")) return "266" + digits.slice(1);
  if (digits.length === 8) return "266" + digits;
  return digits;
}

function validPhone(phone: string) {
  return /^266[256]\d{7}$/.test(normalizePhone(phone));
}

function generateRef() {
  return "LES" + Math.floor(100000 + Math.random() * 900000).toString();
}

function escapeHtml(value: unknown) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendEmail(to: string, subject: string, html: string) {
  if (!RESEND_KEY) return;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "LES-POT <noreply@marotholigrinders.com>",
        to,
        subject,
        html,
      }),
    });
    if (!response.ok) console.error("Resend fail", await response.text());
  } catch (error) {
    console.error("Resend fail", error);
  }
}

const requestHits = new Map<string, { count: number; time: number }>();
function isRateLimited(ip: string) {
  const now = Date.now();
  const hit = requestHits.get(ip);
  if (!hit || now - hit.time > 60000) {
    requestHits.set(ip, { count: 1, time: now });
    return false;
  }
  hit.count++;
  return hit.count > 30;
}

async function getAuthenticatedUser(req: Request) {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error) return null;
  return data.user;
}

async function notifyUnlock(order: any) {
  const gross = Number(order.amount_lsl);
  const artistShare = Math.round(gross * 0.63 * 100) / 100;
  const { data: song } = await admin
    .from("songs")
    .select("title,artist_id")
    .eq("id", order.song_id)
    .single();

  try {
    const { data: buyer } = await admin.auth.admin.getUserById(order.user_id);
    if (buyer?.user?.email) {
      await sendEmail(
        buyer.user.email,
        `Receipt ${order.order_ref}`,
        `<h2>LES-POT Receipt</h2><p>Song: <b>${escapeHtml(song?.title || "Song")}</b></p><p>Amount: M${gross.toFixed(2)} LSL</p><p>Method: EcoCash</p><p>Order: ${escapeHtml(order.order_ref)}</p><p>Tx: ${escapeHtml(order.tx_id)}</p><p>Your song is now in your library.</p>`,
      );
    }
    if (song?.artist_id) {
      const { data: artist } = await admin.auth.admin.getUserById(song.artist_id);
      const { data: earnings } = await admin
        .from("artist_earnings")
        .select("artist_share")
        .eq("artist_id", song.artist_id)
        .eq("status", "available");
      const total = (earnings || []).reduce(
        (sum: number, earning: any) => sum + Number(earning.artist_share),
        0,
      );
      if (artist?.user?.email) {
        await sendEmail(
          artist.user.email,
          "Your song was bought!",
          `<h2>Your song was bought!</h2><p>Song: <b>${escapeHtml(song.title)}</b></p><p>Sale: M${gross.toFixed(2)}</p><p>Your 63%: <b>+M${artistShare.toFixed(2)}</b></p><p>Split: 63% Artist / 23% Platform / 14% Fees</p><p>Ref: ${escapeHtml(order.order_ref)} | Tx: ${escapeHtml(order.tx_id)}</p><p>Available NOW: M${total.toFixed(2)}</p><p>Min withdrawal: M35.00</p>`,
        );
      }
    }
  } catch (error) {
    console.error("Unlock notification fail", error);
  }
}

async function unlockOrder(order: any, txId: string, rawSms: string) {
  const { data, error } = await admin.rpc("grindpay_unlock_order", {
    p_order_id: order.id,
    p_tx_id: txId,
    p_raw_sms: rawSms,
  });

  let unlocked = true;
  if (!error) {
    const result = Array.isArray(data) ? data[0] : data;
    unlocked = !!result && result.status === "unlocked";
  }

  if (error || !unlocked) {
    console.error("UNLOCK RPC FALLBACK", error || "RPC returned no unlock");
    const nowIso = new Date().toISOString();
    const { data: paid, error: updateError } = await admin
      .from("orders")
      .update({ status: "paid", tx_id: txId, raw_sms: rawSms, paid_at: nowIso })
      .eq("id", order.id)
      .eq("status", "pending")
      .select()
      .single();
    if (updateError || !paid) return null;

    const libraryResult = await admin
      .from("user_library")
      .upsert(
        { user_id: paid.user_id, song_id: paid.song_id, order_id: paid.id },
        { onConflict: "user_id,song_id" },
      );
    if (libraryResult.error) console.error("LIBRARY UNLOCK FAIL", libraryResult.error);

    const gross = Number(paid.amount_lsl);
    const artistShare = Math.round(gross * 0.63 * 100) / 100;
    const platformShare = Math.round(gross * 0.23 * 100) / 100;
    const feesShare = Math.round((gross - artistShare - platformShare) * 100) / 100;
    const { data: song } = await admin
      .from("songs")
      .select("artist_id")
      .eq("id", paid.song_id)
      .single();
    if (song?.artist_id) {
      const earningResult = await admin
        .from("artist_earnings")
        .insert({
          artist_id: song.artist_id,
          song_id: paid.song_id,
          order_id: paid.id,
          gross_lsl: gross,
          artist_share: artistShare,
          platform_share: platformShare,
          fees_share: feesShare,
          status: "available",
        });
      if (earningResult.error && !String(earningResult.error.message).includes("duplicate")) {
        console.error("EARNINGS INSERT FAIL", earningResult.error);
      }
    }
    unlocked = true;
  }

  const { data: paid } = await admin
    .from("orders")
    .select("*")
    .eq("id", order.id)
    .single();
  if (paid) await notifyUnlock(paid);
  return paid;
}

serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors(origin) });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);

  const path = new URL(req.url).pathname;

  if (
    path.endsWith("/create-order") ||
    path.endsWith("/grindpay") ||
    path.endsWith("/grindpay/")
  ) {
    const user = await getAuthenticatedUser(req);
    if (!user) return json({ error: "Unauthorized" }, 401, origin);

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }

    const songId = String(body.song_id || "");
    const payer = normalizePhone(String(body.payer_phone || body.phone_number || ""));
    const paymentMethod = String(body.payment_method || "ecocash").toLowerCase();
    if (!["ecocash", "mpesa"].includes(paymentMethod)) {
      return json({ error: "Invalid payment method" }, 400, origin);
    }
    if (!songId) return json({ error: "song_id required" }, 400, origin);
    if (!validPhone(payer)) {
      return json({ error: "Invalid sending number. Enter your EcoCash number." }, 400, origin);
    }

    const { data: song, error: songError } = await admin
      .from("songs")
      .select("id,title,price_maloti,price_grind,artist_id")
      .eq("id", songId)
      .single();
    if (songError || !song) return json({ error: "Song not found" }, 404, origin);

    const amount = Number(song.price_maloti ?? Number(song.price_grind || 0) * 10);
    if (!amount || amount <= 0) return json({ error: "Invalid song price" }, 400, origin);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
    await admin
      .from("orders")
      .update({ status: "expired" })
      .eq("user_id", user.id)
      .eq("status", "pending")
      .lt("expires_at", now.toISOString());

    let order: any = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const ref = generateRef();
      const { data, error } = await admin
        .from("orders")
        .insert({
          order_ref: ref,
          user_id: user.id,
          song_id: songId,
          payer_phone: payer,
          amount_lsl: amount,
          provider: paymentMethod,
          status: "pending",
          expires_at: expiresAt.toISOString(),
        })
        .select()
        .single();
      if (!error) {
        order = data;
        break;
      }
      if (!String(error.message).includes("duplicate") && !String(error.message).includes("unique")) {
        console.error("ORDER INSERT FAIL:", error);
        return json({ error: "Could not create order" }, 500, origin);
      }
    }
    if (!order) return json({ error: "Retry - could not generate order" }, 500, origin);

    const amountText = amount.toFixed(2);
    const ussd = paymentMethod === "mpesa"
      ? "*111#"
      : `*199*4*1*${MERCHANT_CODE}*${amountText}*${order.order_ref}#`;
    const merchantDisplay = paymentMethod === "mpesa" ? MPESA_TILL : `${MERCHANT_CODE} (${MERCHANT_NAME})`;
    const manualSteps = paymentMethod === "mpesa"
      ? `Dial *111# > M-Pesa > Pay Merchant > ${MPESA_TILL} > Amount M${amountText} > Ref ${order.order_ref}`
      : `Dial *199# > 4 Pay Merchant > 1 Pay Merchant > ${MERCHANT_CODE} (${MERCHANT_NAME}) > Amount M${amountText} > Ref ${order.order_ref}`;
    return json(
      {
        ok: true,
        order_id: order.id,
        order_ref: order.order_ref,
        reference: order.order_ref,
        amount_lsl: order.amount_lsl,
        merchant_code: paymentMethod === "mpesa" ? MPESA_TILL : MERCHANT_CODE,
        merchant: paymentMethod === "mpesa" ? MPESA_TILL : MERCHANT_CODE,
        merchant_name: paymentMethod === "mpesa" ? "M-Pesa" : MERCHANT_NAME,
        ussd,
        manual_steps: manualSteps,
        expires_at: order.expires_at,
        song_title: song.title,
      },
      201,
      origin,
    );
  }

  if (path.endsWith("/check-status")) {
    const user = await getAuthenticatedUser(req);
    if (!user) return json({ error: "Unauthorized" }, 401, origin);
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }
    const { data } = await admin
      .from("orders")
      .select("id,status,order_ref,amount_lsl,expires_at")
      .eq("id", body.order_id)
      .eq("user_id", user.id)
      .single();
    if (!data) return json({ error: "Not found" }, 404, origin);
    return json(data, 200, origin);
  }

  if (path.endsWith("/sms-webhook")) {
    const ip = req.headers.get("x-forwarded-for") || "unknown";
    if (isRateLimited(ip)) return json({ error: "Rate limited" }, 429, origin);
    if (!BRIDGE_SECRET || req.headers.get("X-Bridge-Secret") !== BRIDGE_SECRET) {
      return json({ error: "Unauthorized" }, 401, origin);
    }

    let payload: any = {};
    try {
      payload = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }

    const sender = String(payload.sender || "").toUpperCase();
    const message = String(payload.message || payload.body || "");
    const { data: log } = await admin
      .from("sms_audit_logs")
      .insert({ sender, message, parse_status: "received" })
      .select()
      .single();
    const logId = log?.id;

    if (!sender.includes("ECOCASH") && !sender.includes("ECONET")) {
      if (logId) {
        await admin.from("sms_audit_logs").update({ parse_status: "ignored" }).eq("id", logId);
      }
      return json({ status: "ignored" }, 200, origin);
    }

    const amountMatch =
      message.match(/received\s+M\s*(\d+(?:\.\d{1,2})?)/i) ||
      message.match(/(?:M|LSL)\s*(\d+(?:\.\d{1,2})?)/i);
    const refMatch = message.toUpperCase().match(/\b(LES\d{6})\b/);
    const txMatch =
      message.match(/(?:Ref|Receipt|ID|Txn|Trans)[:.\s#-]*([A-Z0-9.\-]{6,20})/i);
    const phoneMatch = message.match(/\b((?:266)?[256]\d{7})\b/);
    if (!amountMatch) {
      if (logId) {
        await admin.from("sms_audit_logs").update({ parse_status: "unparseable" }).eq("id", logId);
      }
      return json({ status: "unparseable_sms" }, 200, origin);
    }

    const txId = (txMatch?.[1] || refMatch?.[1] || `SMS-${Date.now()}`).toUpperCase();
    const amount = parseFloat(amountMatch[1]);
    const ref = refMatch?.[1] || null;
    const smsPhone = phoneMatch ? normalizePhone(phoneMatch[1]) : null;
    if (txId && !txId.startsWith("SMS-")) {
      const { data: duplicate } = await admin
        .from("orders")
        .select("id")
        .eq("tx_id", txId)
        .maybeSingle();
      if (duplicate) {
        if (logId) {
          await admin.from("sms_audit_logs").update({ parse_status: "duplicate_tx" }).eq("id", logId);
        }
        return json({ status: "duplicate_tx" }, 200, origin);
      }
    }

    const nowIso = new Date().toISOString();
    let candidates: any[] = [];
    if (ref) {
      const { data } = await admin
        .from("orders")
        .select("*")
        .eq("status", "pending")
        .eq("order_ref", ref)
        .eq("amount_lsl", amount)
        .gte("expires_at", nowIso);
      candidates = data || [];
    }
    if (candidates.length === 0 && smsPhone) {
      const { data } = await admin
        .from("orders")
        .select("*")
        .eq("status", "pending")
        .eq("payer_phone", smsPhone)
        .eq("amount_lsl", amount)
        .gte("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(2);
      candidates = data || [];
    }
    if (candidates.length === 0) {
      if (logId) {
        await admin.from("sms_audit_logs").update({ parse_status: "no_match" }).eq("id", logId);
      }
      return json({ status: "no_matching_order" }, 200, origin);
    }
    if (candidates.length > 1) {
      if (logId) {
        await admin.from("sms_audit_logs").update({ parse_status: "ambiguous" }).eq("id", logId);
      }
      return json({ status: "ambiguous" }, 200, origin);
    }

    const paid = await unlockOrder(candidates[0], txId, message);
    if (!paid) {
      if (logId) {
        await admin.from("sms_audit_logs").update({ parse_status: "already_processed" }).eq("id", logId);
      }
      return json({ status: "already_processed" }, 200, origin);
    }
    if (logId) {
      await admin
        .from("sms_audit_logs")
        .update({ parse_status: "matched", matched_order_id: paid.id })
        .eq("id", logId);
    }
    return json({ status: "unlocked", order_ref: paid.order_ref }, 200, origin);
  }

  if (path.endsWith("/flutterwave-webhook")) {
    if (!FLW_SECRET) return json({ error: "Webhook secret not configured" }, 503, origin);
    if (req.headers.get("verif-hash") !== FLW_SECRET) {
      return json({ error: "Unauthorized" }, 401, origin);
    }

    let payload: any = {};
    try {
      payload = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }
    const data = payload.data || payload;
    const txRef = String(data.tx_ref || data.txRef || "");
    const status = String(data.status || "").toLowerCase();
    const txId = String(data.id || data.transaction_id || "");
    if (status !== "successful") return json({ status: "ignored_not_successful" }, 200, origin);
    if (!txRef) return json({ error: "tx_ref required" }, 400, origin);

    const { data: order } = await admin
      .from("orders")
      .select("*")
      .eq("order_ref", txRef)
      .eq("status", "pending")
      .single();
    if (!order) return json({ status: "no_matching_order" }, 200, origin);

    if (data.amount != null && Number(data.amount) !== Number(order.amount_lsl)) {
      return json({ error: "Amount mismatch" }, 400, origin);
    }
    if (data.currency != null && String(data.currency).toUpperCase() !== "LSL") {
      return json({ error: "Currency mismatch" }, 400, origin);
    }
    const paid = await unlockOrder(order, `FLW-${txId || txRef}`, JSON.stringify(payload).slice(0, 2000));
    if (!paid) return json({ status: "already_processed" }, 200, origin);
    return json({ status: "unlocked", order_ref: order.order_ref }, 200, origin);
  }

  if (path.endsWith("/request-withdrawal")) {
    const user = await getAuthenticatedUser(req);
    if (!user) return json({ error: "Unauthorized" }, 401, origin);
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400, origin);
    }
    const phone = normalizePhone(String(body.phone_econet || ""));
    if (!validPhone(phone)) {
      return json({ error: "Valid EcoCash phone required" }, 400, origin);
    }

    const { data, error } = await admin.rpc("grindpay_request_withdrawal", {
      p_artist_id: user.id,
      p_phone_econet: phone,
    });
    let result = Array.isArray(data) ? data[0] : data;
    if (error) {
      const { data: pend } = await admin
        .from("withdrawal_requests")
        .select("id")
        .eq("artist_id", user.id)
        .in("status", ["requested", "approved", "processing"])
        .maybeSingle();
      if (pend) {
        result = { status: "pending_exists" };
      } else {
        const { data: rows } = await admin
          .from("artist_earnings")
          .select("artist_share")
          .eq("artist_id", user.id)
          .eq("status", "available");
        const available = (rows || []).reduce(
          (sum: number, row: any) => sum + Number(row.artist_share),
          0,
        );
        if (available < MIN_WITHDRAWAL) {
          result = { status: "minimum_not_met", available };
        } else {
          const amount = Math.round(available * 100) / 100;
          const { data: withdrawal, error: withdrawalError } = await admin
            .from("withdrawal_requests")
            .insert({
              artist_id: user.id,
              amount_lsl: amount,
              phone_econet: phone,
              status: "requested",
            })
            .select()
            .single();
          if (withdrawalError) return json({ error: "Could not request withdrawal" }, 500, origin);
          await admin
            .from("artist_earnings")
            .update({ status: "pending_payout" })
            .eq("artist_id", user.id)
            .eq("status", "available");
          result = { status: "requested", ...withdrawal };
        }
      }
    }
    if (!result) return json({ error: "Could not request withdrawal" }, 500, origin);
    if (result.status === "minimum_not_met") {
      return json(
        { error: `Minimum M${MIN_WITHDRAWAL} required. Available: M${Number(result.available).toFixed(2)}` },
        400,
        origin,
      );
    }
    if (result.status === "pending_exists") {
      return json({ error: "You already have a pending withdrawal" }, 400, origin);
    }
    return json({ success: true, withdrawal: result }, 201, origin);
  }

  return json({ error: "Not found" }, 404, origin);
});
