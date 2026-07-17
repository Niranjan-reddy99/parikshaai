package in.parikshagpt.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import in.parikshagpt.app.billing.PlayBillingPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PlayBillingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
