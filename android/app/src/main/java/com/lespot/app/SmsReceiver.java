package com.lespot.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

public class SmsReceiver extends BroadcastReceiver {

    private static final String TAG = "LESPOT_BRIDGE";
    private static final String WEBHOOK_URL = "https://mmkxiniybctmgoozaecp.supabase.co/functions/v1/grindpay/sms-webhook";

    // Never commit the real secret to GitHub
    private static final String BRIDGE_SECRET = "PUT-YOUR-SMS-BRIDGE-SECRET-HERE";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;

        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messages == null || messages.length == 0) return;

        for (SmsMessage msg : messages) {
            if (msg == null) continue;

            String sender = msg.getDisplayOriginatingAddress();
            String body = msg.getDisplayMessageBody();

            if (sender == null || body == null) continue;

            String senderUpper = sender.toUpperCase();
            // Only forward EcoCash / Econet — ignore all other SMS for privacy + battery
            if (!senderUpper.contains("ECOCASH") && !senderUpper.contains("ECONET")) {
                continue;
            }

            Log.d(TAG, "EcoCash SMS from: " + sender);

            // Use background thread so we don't block SMS delivery
            // Use single executor so messages stay in order
            Executors.newSingleThreadExecutor().execute(() -> forward(sender, body));
        }
    }
    void forward(String message, String sender) {
        try {
            String SECRET = "PUT-YOUR-SMS_BRIDGE_SECRET-HERE";
            JSONObject j = new JSONObject();
            j.put("sender", sender);
            j.put("message", message);
        
            URL url = new URI("https://mmkxiniybctmgoozaecp.supabase.co/functions/v1/grindpay/sms-webhook").toURL();
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setRequestMethod("POST");
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("X-Bridge-Secret", SECRET);
            c.setDoOutput(true);
            OutputStream os = c.getOutputStream();
            os.write(j.toString().getBytes());
            os.close();
            Log.d("BRIDGE", "Forwarded: " + c.getResponseCode());
        } catch (Exception e) { Log.e("BRIDGE", "fail", e); }
    }
}
