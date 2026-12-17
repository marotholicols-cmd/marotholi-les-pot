package com.lespot.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] msgs = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        for (SmsMessage m : msgs) {
            String sender = m.getDisplayOriginatingAddress();
            String body = m.getDisplayMessageBody();
            if (sender == null) continue;
            String s = sender.toUpperCase();
            if (!s.contains("ECOCASH") && !s.contains("ECONET")) continue;
            new Thread(() -> forward(body, sender)).start();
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
