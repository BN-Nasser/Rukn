package org.rukn.Rukn;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Auto-silent at adhan: ACTION_SILENCE silences the ringer and schedules
 * the restore; ACTION_RESTORE brings the ringer back. Rukn 1.1.22.
 */
public class SilentReceiver extends BroadcastReceiver {
    static final String ACTION_SILENCE = "org.rukn.Rukn.ACTION_SILENCE";
    static final String ACTION_RESTORE = "org.rukn.Rukn.ACTION_RESTORE";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_SILENCE.equals(action)) {
            RuknPrayerToolsPlugin.silenceNow(context);
        } else if (ACTION_RESTORE.equals(action)) {
            RuknPrayerToolsPlugin.restoreNow(context);
        }
    }
}
