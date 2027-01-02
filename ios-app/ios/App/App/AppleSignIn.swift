import AuthenticationServices
import Capacitor

/// Apple's own sign-in sheet, offered to the pages as `AppleSignIn`.
@objc(AppleSignInPlugin)
final class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppleSignInPlugin"
    let jsName = "AppleSignIn"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
    ]
    private var pending: CAPPluginCall?

    /// `nonce` is already hashed by the page, which keeps the original to prove the answer is its own.
    @objc func authorize(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pending == nil else { return call.reject("Busy", "busy") }
            self.pending = call
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = call.getString("nonce")
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    /// Tells whether this person still lets the app use their Apple account.
    @objc func state(_ call: CAPPluginCall) {
        guard let user = call.getString("user") else { return call.reject("No user", "user") }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: user) { state, _ in
            call.resolve(["revoked": state == .revoked])
        }
    }
}

extension AppleSignInPlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        let call = pending
        pending = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
            call?.reject("No token", "token")
            return
        }
        // Apple gives the name only the first time.
        call?.resolve(["token": token, "name": credential.fullName?.givenName ?? ""])
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let call = pending
        pending = nil
        let canceled = (error as? ASAuthorizationError)?.code == .canceled
        call?.reject(error.localizedDescription, canceled ? "canceled" : "failed")
    }
}
