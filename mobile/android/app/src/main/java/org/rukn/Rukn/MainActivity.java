package org.rukn.Rukn;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        /* Rukn 1.1.17: home-screen widget plugin (bridge.widget.push). */
        registerPlugin(RuknWidgetPlugin.class);
        /* Backup folder (storage access framework). */
        registerPlugin(RuknBackupPlugin.class);
        /* Rukn 1.1.22: persistent next-prayer alert + auto-silent. */
        registerPlugin(RuknPrayerToolsPlugin.class);
        /* Rukn 1.1.25: in-app update (download + system installer). */
        registerPlugin(RuknUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

