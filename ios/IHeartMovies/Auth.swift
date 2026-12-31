import Foundation

/// Public sign-in settings served by the API at /api/config.
struct RemoteConfig: Codable, Equatable {
    /// "firebase" when hosted; "dev" when the server runs locally without sign-in.
    var authMode: String
    var apiKey: String
    var tenantId: String

    var isDev: Bool { authMode == "dev" }
}

/// A signed-in identity. Stored only in the Keychain.
struct Session: Codable, Equatable {
    var idToken: String
    var refreshToken: String
    var email: String
    var expiresAt: Date
    /// The sign-in tenant this session belongs to, so it is never sent to another server's tenant.
    var tenantId: String

    var needsRefresh: Bool { expiresAt.timeIntervalSinceNow < 300 }
}

enum AuthError: LocalizedError {
    case firebase(String)
    case network

    var errorDescription: String? {
        switch self {
        case .network:
            return "Could not reach the sign-in service. Check your connection and try again."
        case .firebase(let message):
            let code = message.split(separator: " ").first.map(String.init) ?? message
            switch code {
            case "EMAIL_EXISTS": return "That email already has an account. Sign in instead."
            case "INVALID_LOGIN_CREDENTIALS", "INVALID_PASSWORD", "EMAIL_NOT_FOUND", "INVALID_EMAIL":
                return "Check your email and password and try again."
            case "WEAK_PASSWORD": return "Choose a password with at least 8 characters."
            case "TOO_MANY_ATTEMPTS_TRY_LATER": return "Too many attempts. Wait a few minutes and try again."
            case "USER_DISABLED": return "This account has been disabled."
            case "TOKEN_EXPIRED", "INVALID_REFRESH_TOKEN", "USER_NOT_FOUND", "INVALID_ID_TOKEN":
                return "Your session has expired. Please sign in again."
            default: return "Sign-in failed (\(code))."
            }
        }
    }
}

/// Direct client of the Firebase Identity Toolkit REST API, scoped to this app's
/// Identity Platform tenant. No Firebase SDK is needed.
struct FirebaseAuth {
    var config: RemoteConfig

    private let identity = URL(string: "https://identitytoolkit.googleapis.com/v1/")!
    private let secure = URL(string: "https://securetoken.googleapis.com/v1/")!

    func signIn(email: String, password: String) async throws -> Session {
        let r: TokenResponse = try await post("accounts:signInWithPassword", [
            "email": email, "password": password, "returnSecureToken": true, "tenantId": config.tenantId,
        ])
        return r.session(email: email, tenantId: config.tenantId)
    }

    /// Creates the account and sends the verification email. The user signs in after verifying.
    func signUp(email: String, password: String) async throws {
        let r: TokenResponse = try await post("accounts:signUp", [
            "email": email, "password": password, "returnSecureToken": true, "tenantId": config.tenantId,
        ])
        let _: TokenResponse = try await post("accounts:sendOobCode", [
            "requestType": "VERIFY_EMAIL", "idToken": r.idToken ?? "", "tenantId": config.tenantId,
        ])
    }

    func sendPasswordReset(email: String) async throws {
        let _: TokenResponse = try await post("accounts:sendOobCode", [
            "requestType": "PASSWORD_RESET", "email": email, "tenantId": config.tenantId,
        ])
    }

    func refresh(_ s: Session) async throws -> Session {
        var request = URLRequest(url: secure.appending(path: "token").appending(queryItems: [.init(name: "key", value: config.apiKey)]))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = "grant_type=refresh_token&refresh_token=\(s.refreshToken)".data(using: .utf8)
        let (data, response) = try await perform(request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw firebaseError(data) }
        let r = try JSONDecoder().decode(RefreshResponse.self, from: data)
        return Session(
            idToken: r.id_token,
            refreshToken: r.refresh_token,
            email: s.email,
            expiresAt: Date().addingTimeInterval(Double(r.expires_in) ?? 3600),
            tenantId: s.tenantId
        )
    }

    private func post<T: Decodable>(_ method: String, _ body: [String: Any]) async throws -> T {
        var request = URLRequest(url: identity.appending(path: method).appending(queryItems: [.init(name: "key", value: config.apiKey)]))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await perform(request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw firebaseError(data) }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func perform(_ request: URLRequest) async throws -> (Data, URLResponse) {
        var r = request
        r.timeoutInterval = 30
        do { return try await URLSession.shared.data(for: r) } catch { throw AuthError.network }
    }

    private func firebaseError(_ data: Data) -> AuthError {
        if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let err = obj["error"] as? [String: Any],
           let message = err["message"] as? String {
            return .firebase(message)
        }
        return .firebase("UNKNOWN")
    }

    private struct TokenResponse: Decodable {
        var idToken: String?
        var refreshToken: String?
        var email: String?
        var expiresIn: String?

        func session(email fallbackEmail: String, tenantId: String) -> Session {
            Session(
                idToken: idToken ?? "",
                refreshToken: refreshToken ?? "",
                email: email ?? fallbackEmail,
                expiresAt: Date().addingTimeInterval(Double(expiresIn ?? "3600") ?? 3600),
                tenantId: tenantId
            )
        }
    }

    private struct RefreshResponse: Decodable {
        var id_token: String
        var refresh_token: String
        var expires_in: String
    }
}
