package be.kadeon.whist;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Apple has no sign-in sheet on Android: its page opens in the phone's browser, which then calls the app back
 * at be.kadeon.whist://apple. The page checks that the answer matches its own question.
 */
@CapacitorPlugin(name = "WebSignIn")
public class WebSignIn extends Plugin {

    private PluginCall waiting;
    private boolean left;

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://appleid.apple.com/")) {
            call.reject("Address", "failed");
            return;
        }
        getActivity().runOnUiThread(() -> {
            finish(null);
            waiting = call;
            left = false;
            try {
                new CustomTabsIntent.Builder().build().launchUrl(getActivity(), Uri.parse(url));
            } catch (ActivityNotFoundException error) {
                waiting = null;
                call.reject("No browser", "failed");
            }
        });
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri answer = intent.getData();
        if (answer != null && "be.kadeon.whist".equals(answer.getScheme()) && "apple".equals(answer.getHost())) finish(answer.toString());
    }

    @Override
    protected void handleOnPause() {
        left = waiting != null;
    }

    /** An answer arrives just before the app is back on screen: without one, the person closed the page. */
    @Override
    protected void handleOnResume() {
        if (left) finish(null);
    }

    private void finish(String answer) {
        PluginCall call = waiting;
        waiting = null;
        left = false;
        if (call == null) return;
        if (answer == null) call.reject("Canceled", "canceled");
        else call.resolve(new JSObject().put("url", answer));
    }
}
