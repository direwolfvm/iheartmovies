import Foundation
import Observation

/// Who is signed in, and whether the current server needs sign-in at all.
///
/// The hosted server checks a Firebase ID token on every request; a server run locally
/// for development ("dev" mode) needs no sign-in. Which one applies comes from the
/// server's own /api/config, fetched once per server address.
@MainActor
@Observable
final class Account {
    static let shared = Account()

    enum Phase: Equatable {
        /// Show the list. Also covers "still loading" and "can't reach the server",
        /// which the list screen draws itself.
        case ready
        case signedOut
        /// Signed in, but the server refused: email not verified, or not on the family's list.
        case forbidden(String)
    }

    private(set) var phase: Phase = .ready
    private(set) var session: Session?
    /// A line for the sign-in screen, such as "Your session has expired."
    var notice: String?

    private var configs: [String: RemoteConfig] = [:]
    private var fetching: [String: Task<RemoteConfig, Error>] = [:]
    private static let sessionAccount = "session"

    private init() {
        if let data = Keychain.load(account: Self.sessionAccount) {
            session = try? JSONDecoder().decode(Session.self, from: data)
        }
    }

    /// The current server's sign-in settings, if they have been fetched.
    var config: RemoteConfig? { configs[API.normalized(API.server)] }

    /// True when the current server uses real sign-in and someone is signed in.
    var signedInEmail: String? {
        guard let config, !config.isDev, let session, session.tenantId == config.tenantId else { return nil }
        return session.email
    }

    // MARK: Used by API

    func config(for server: String) async throws -> RemoteConfig {
        if let known = configs[server] { return known }
        // Calls that start together share one fetch.
        if let running = fetching[server] { return try await running.value }
        let fetch = Task { try await API.config(server: server) }
        fetching[server] = fetch
        defer { fetching[server] = nil }
        let fresh = try await fetch.value
        configs[server] = fresh
        return fresh
    }

    /// A bearer token for this server, or nil when it needs no sign-in.
    /// Throws a 401 `APIError` (and shows the sign-in screen) when nobody is signed in.
    func token(for server: String, forceRefresh: Bool = false) async throws -> String? {
        let config = try await config(for: server)
        if config.isDev { return nil }
        guard var current = session, current.tenantId == config.tenantId else {
            if server == API.normalized(API.server) { phase = .signedOut }
            throw APIError(message: "Please sign in.", status: 401)
        }
        if forceRefresh || current.needsRefresh {
            do {
                current = try await FirebaseAuth(config: config).refresh(current)
                setSession(current)
            } catch AuthError.network {
                throw APIError(message: "Can't reach the sign-in service right now.")
            } catch {
                expire(error.localizedDescription)
                throw APIError(message: "Please sign in again.", status: 401)
            }
        }
        return current.idToken
    }

    /// The server rejected the session even after a refresh.
    func expire(_ message: String = "Your session has expired. Please sign in again.") {
        setSession(nil)
        notice = message
        phase = .signedOut
    }

    func refuse(_ message: String) {
        phase = .forbidden(message)
    }

    // MARK: Used by the screens

    func signIn(email: String, password: String) async throws {
        let config = try await config(for: API.normalized(API.server))
        setSession(try await FirebaseAuth(config: config).signIn(email: email, password: password))
        notice = nil
        phase = .ready
    }

    func signUp(email: String, password: String) async throws {
        let config = try await config(for: API.normalized(API.server))
        try await FirebaseAuth(config: config).signUp(email: email, password: password)
    }

    func sendPasswordReset(email: String) async {
        guard let config = try? await config(for: API.normalized(API.server)) else { return }
        try? await FirebaseAuth(config: config).sendPasswordReset(email: email)
    }

    func signOut() {
        setSession(nil)
        notice = nil
        phase = .signedOut
    }

    /// After "not allowed": get a fresh token (a newly verified email only shows up in a
    /// new one) and go back to the list, which asks the server again.
    func tryAgain() async {
        _ = try? await token(for: API.normalized(API.server), forceRefresh: true)
        if case .forbidden = phase { phase = .ready }
    }

    /// The server address changed in Settings: forget what we knew and start over.
    func serverChanged() {
        configs = [:]
        notice = nil
        phase = .ready
    }

    private func setSession(_ value: Session?) {
        session = value
        if let value, let data = try? JSONEncoder().encode(value) {
            Keychain.save(data, account: Self.sessionAccount)
        } else {
            Keychain.delete(account: Self.sessionAccount)
        }
    }
}
