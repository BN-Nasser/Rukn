package org.rukn.Rukn;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * RuknWidget Capacitor plugin — Rukn 1.1.17 (misc).
 *
 * JS side: bridge.widget.push({ templateId, nextPrayer, nextPrayerAt,
 * iqamaMinutes, ayah, hijri, config }) → Capacitor.Plugins.RuknWidget
 * .update({ data }) here. The payload is stored in SharedPreferences
 * ("rukn_widget_data") and a broadcast wakes RuknWidgetProvider, which
 * renders the Android home-screen widget from it. If the widget was
 * never added to the home screen, the data simply waits until the user
 * adds it (long-press home screen → Widgets → رُكن).
 */
@CapacitorPlugin(name = "RuknWidget")
public class RuknWidgetPlugin extends Plugin {

    private static final String PREFS = "rukn_widget_data";
    private static final String KEY_DATA = "data";

    @PluginMethod
    public void update(PluginCall call) {
        try {
            JSObject data = call.getObject("data");
            JSONObject payload = data != null ? data : new JSObject();
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            /* Rukn 1.1.23: merge into the stored payload instead of
             * replacing it. The app auto-pushes times every minute while
             * the widget studio pushes shape/ayah on demand — merging
             * keeps keys neither side currently carries. */
            JSONObject merged = new JSONObject();
            String raw = prefs.getString(KEY_DATA, null);
            if (raw != null && !raw.isEmpty()) {
                try { merged = new JSONObject(raw); } catch (Exception ignored) { merged = new JSONObject(); }
            }
            java.util.Iterator<String> keys = payload.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                merged.put(key, payload.opt(key));
            }
            prefs.edit().putString(KEY_DATA, merged.toString()).apply();
            broadcastUpdate(context, RuknWidgetProvider.class);
            broadcastUpdate(context, RuknTimesWidgetProvider.class);
            broadcastUpdate(context, RuknNextWidgetProvider.class);
            call.resolve();
        } catch (Exception e) {
            call.reject("widget update failed: " + e.getMessage());
        }
    }

    private void broadcastUpdate(Context context, Class<?> provider) {
        Intent intent = new Intent(context, provider);
        intent.setAction(RuknWidgetProvider.ACTION_RUKN_WIDGET_UPDATE);
        context.sendBroadcast(intent);
    }
}

