package org.rukn.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RuknNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
