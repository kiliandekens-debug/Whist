package be.kadeon.whist;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/** Google's own account sheet. `clientId` is the site's, `nonce` is already hashed by the page. */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignIn extends Plugin {

    @PluginMethod
    public void authorize(PluginCall call) {
        String client = call.getString("clientId");
        String nonce = call.getString("nonce");
        if (client == null || nonce == null) {
            call.reject("Missing", "failed");
            return;
        }
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(client).setNonce(nonce).build())
            .build();
        CredentialManager.create(getContext()).getCredentialAsync(getActivity(), request, null, ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential credential = response.getCredential();
                    if (!(credential instanceof CustomCredential)) {
                        call.reject("Unexpected credential", "failed");
                        return;
                    }
                    try {
                        call.resolve(new JSObject().put("token", GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken()));
                    } catch (Exception error) {
                        call.reject("No token", "failed");
                    }
                }

                @Override
                public void onError(@NonNull GetCredentialException error) {
                    call.reject(error.getMessage(), error instanceof GetCredentialCancellationException ? "canceled" : "failed");
                }
            });
    }
}
