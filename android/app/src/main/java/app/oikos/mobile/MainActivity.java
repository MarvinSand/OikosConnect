package app.oikos.mobile;

import android.os.Bundle;
import app.oikos.mobile.widgets.OikosWidgetsPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OikosWidgetsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
