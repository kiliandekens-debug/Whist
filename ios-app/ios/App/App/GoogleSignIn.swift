import AuthenticationServices
import Capacitor
import CryptoKit

/// Google's sign-in page in the system's secure browser sheet, offered to the pages as `GoogleSignIn`.
@objc(GoogleSignInPlugin)
final class GoogleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "GoogleSignInPlugin"
    let jsName = "GoogleSignIn"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)]
    private var session: ASWebAuthenticationSession?

    private struct Answer: Decodable { let id_token: String }

    /// `nonce` is already hashed by the page. No secret: the code only works with the verifier made here.
    @objc func authorize(_ call: CAPPluginCall) {
        guard let client = call.getString("clientId"), let nonce = call.getString("nonce") else { return call.reject("Missing", "failed") }
        // Google gives an iPhone app its own address: its identifier, written backwards.
        let scheme = client.split(separator: ".").reversed().joined(separator: ".")
        let redirect = scheme + ":/oauth2redirect"
        let verifier = Self.random(), state = Self.random()
        let challenge = Self.encode(Data(SHA256.hash(data: Data(verifier.utf8))))
        let query = ["client_id": client, "redirect_uri": redirect, "response_type": "code", "scope": "openid email profile",
                     "code_challenge": challenge, "code_challenge_method": "S256", "state": state, "nonce": nonce, "prompt": "select_account"]
        guard let url = URL(string: "https://accounts.google.com/o/oauth2/v2/auth?" + Self.form(query)) else { return call.reject("Address", "failed") }
        DispatchQueue.main.async {
            guard self.session == nil else { return call.reject("Busy", "busy") }
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] answer, error in
                DispatchQueue.main.async { self?.session = nil }
                if let error {
                    let canceled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    return call.reject(error.localizedDescription, canceled ? "canceled" : "failed")
                }
                let items = answer.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                let value = { (name: String) in items.first { $0.name == name }?.value }
                if value("error") == "access_denied" { return call.reject("Canceled", "canceled") }
                guard value("state") == state, let code = value("code") else { return call.reject("No code", "failed") }
                Self.exchange(["client_id": client, "code": code, "code_verifier": verifier,
                               "grant_type": "authorization_code", "redirect_uri": redirect], for: call)
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Not started", "failed")
            }
        }
    }

    private static func exchange(_ values: [String: String], for call: CAPPluginCall) {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(form(values).utf8)
        URLSession.shared.dataTask(with: request) { data, _, _ in
            guard let data, let answer = try? JSONDecoder().decode(Answer.self, from: data) else { return call.reject("No token", "failed") }
            call.resolve(["token": answer.id_token])
        }.resume()
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    private static func random() -> String { encode(Data((0..<32).map { _ in UInt8.random(in: .min ... .max) })) }

    private static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func form(_ values: [String: String]) -> String {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return values.map { $0 + "=" + ($1.addingPercentEncoding(withAllowedCharacters: allowed) ?? "") }.joined(separator: "&")
    }
}
