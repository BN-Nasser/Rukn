package org.rukn.Rukn;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Fires right after a prayer's adhan so the persistent alert flips to
 * the following prayer. Rukn 1.1.22.
 */
public class PrayerAlertReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        RuknPrayerToolsPlugin.refreshAlert(context);
    }
}
