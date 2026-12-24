package com.lespot.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class SmsReceiver extends BroadcastReceiver {

    private static final String TAG = "LesPotSms";
    // LOCAL BUILD ONLY - never commit real secret. Keep placeholder in GitHub.
    private static final String BRIDGE_SECRET = "PUT-YOUR-SMS-BRIDGE-SECRET-HERE";
    private static final String BRIDGE_URL = "https://rljbbcfvhmhhpmlkaxvx.supabase.co/functions/v1/grindpay";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
            return;
        }
        Bundle bundle = intent.getExtras();
        if (bundle == null) return;

        Object[] pdus = (Object[]) bundle.get("pdus");
        String format = bundle.getString("format");
        if (pdus == null) return;

        StringBuilder fullBody = new StringBuilder();
        String sender = "";
        for (Object pdu : pdus) {
            SmsMessage msg = SmsMessage.createFromPdu((byte[]) pdu, format);
            if (msg == null) continue;
            sender = msg.getDisplayOriginatingAddress();
            fullBody.append(msg.getMessageBody());
        }

        String body = fullBody.toString();
        if (body.isEmpty()) return;

        String upper = body.toUpperCase();
        // Only forward EcoCash / Econet messages
        boolean isEcoCash = upper.contains("ECOCASH") || upper.contains("ECONET")
                || sender.contains("ECOCASH") || sender.contains("ECONET")
                || sender.equals("161") || sender.equals("120");
        if (!isEcoCash) {
            Log.d(TAG, "Ignoring non-EcoCash SMS from " + sender);
            return;
        }

        Log.d(TAG, "Forwarding EcoCash SMS from " + sender + ": " + body);
        forwardInBackground(body, sender);
    }

    private void forwardInBackground(final String body, final String sender) {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                // Java 17 compatible - NO URI.toURL()
                URL url = new URL(BRIDGE_URL);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(15000);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("x-bridge-secret", BRIDGE_SECRET);

                String json = "{\"sender\":\"" + escape(sender) + "\",\"body\":\"" + escape(body) + "\"}";
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }

                int code = conn.getResponseCode();
                Log.d(TAG, "Bridge response: " + code);
            } catch (Exception e) {
                Log.e(TAG, "Bridge forward failed", e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private String escape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ").replace("\r", " ");
    }
}