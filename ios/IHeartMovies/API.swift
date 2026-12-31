import Foundation

struct APIError: LocalizedError {
    let message: String
    /// The HTTP status, or 0 when the server was not reached.
    var status = 0
    var errorDescription: String? { message }
}

/// Talks to the I ♥ Movies web server. The address is set in Settings.
enum API {
    static let serverKey = "serverURL"
    /// The hosted service. For local work, enter http://127.0.0.1:8710 in Settings.
    static let defaultServer = "https://iheartmovies-650621702399.us-east4.run.app"

    static var server: String {
        let saved = UserDefaults.standard.string(forKey: serverKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return saved.isEmpty ? defaultServer : saved
    }

    static func normalized(_ server: String) -> String {
        var base = server.trimmingCharacters(in: .whitespacesAndNewlines)
        while base.hasSuffix("/") { base.removeLast() }
        return base
    }

    private static func makeSession(timeout: TimeInterval) -> URLSession {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = timeout
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }

    private static let session = makeSession(timeout: 15)
    /// For the one call that looks up dozens of titles before it answers.
    private static let patientSession = makeSession(timeout: 120)

    private struct Failure: Decodable { let error: String }

    /// Routes anyone may call. Everything else needs a signed-in family member on the hosted server.
    private static let open: Set<String> = ["/api/health", "/api/config"]

    private static func request<T: Decodable>(
        _ method: String,
        _ path: String,
        query: [URLQueryItem] = [],
        body: [String: Any]? = nil,
        server override: String? = nil,
        patient: Bool = false
    ) async throws -> T {
        let base = normalized(override ?? server)
        guard var components = URLComponents(string: base + path), components.host != nil else {
            throw APIError(message: "The server address doesn't look right.")
        }
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw APIError(message: "The server address doesn't look right.") }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if patient { req.timeoutInterval = 120 }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let needsAuth = !open.contains(path)
        // nil means this server needs no sign-in (local development).
        var token: String?
        if needsAuth { token = try await Account.shared.token(for: base) }
        let urlSession = patient ? patientSession : session

        var (data, status) = try await perform(req, token: token, in: urlSession)
        if status == 401, token != nil {
            // The token may have been revoked or gone stale: refresh once and retry.
            let fresh = try await Account.shared.token(for: base, forceRefresh: true)
            (data, status) = try await perform(req, token: fresh, in: urlSession)
        }
        guard (200..<300).contains(status) else {
            let detail = (try? JSONDecoder().decode(Failure.self, from: data))?.error
            if token != nil, status == 401 {
                await Account.shared.expire()
            } else if token != nil, status == 403 {
                await Account.shared.refuse(detail ?? "This account can't open the family's list.")
            }
            throw APIError(message: detail ?? "The server said no (\(status)).", status: status)
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError(message: "The server sent something unexpected.", status: status)
        }
    }

    private static func perform(_ request: URLRequest, token: String?, in session: URLSession) async throws -> (Data, Int) {
        var req = request
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        do {
            let (data, response) = try await session.data(for: req)
            guard let http = response as? HTTPURLResponse else {
                throw APIError(message: "Can't reach the movie list right now.")
            }
            return (data, http.statusCode)
        } catch let error as APIError {
            throw error
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw APIError(message: "Can't reach the movie list right now.")
        }
    }

    static func config(server: String) async throws -> RemoteConfig {
        do {
            return try await request("GET", "/api/config", server: server)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            // Whatever went wrong, the app cannot use this server yet.
            throw APIError(message: "Can't reach the movie list right now.")
        }
    }

    static func library() async throws -> Library {
        try await request("GET", "/api/library")
    }

    static func health(server: String) async throws -> Bool {
        struct Health: Decodable { let ok: Bool }
        let health: Health = try await request("GET", "/api/health", server: server)
        return health.ok
    }

    static func search(_ text: String) async throws -> [SearchResult] {
        let response: SearchResponse = try await request("GET", "/api/search", query: [URLQueryItem(name: "q", value: text)])
        return response.results
    }

    static func add(tmdbId: Int, mediaType: MediaType, seen: Bool) async throws -> Library {
        try await request("POST", "/api/titles", body: ["tmdbId": tmdbId, "mediaType": mediaType.rawValue, "seen": seen])
    }

    static func update(_ id: String, seen: Bool? = nil, holiday: Bool? = nil) async throws -> Library {
        var body: [String: Any] = [:]
        if let seen { body["seen"] = seen }
        if let holiday { body["holiday"] = holiday }
        return try await request("PATCH", "/api/titles/\(id)", body: body)
    }

    static func setSeason(_ id: String, season: Int, seen: Bool) async throws -> Library {
        try await request("PATCH", "/api/titles/\(id)/seasons/\(season)", body: ["seen": seen])
    }

    static func remove(_ id: String) async throws -> Library {
        try await request("DELETE", "/api/titles/\(id)")
    }

    static func seriesDetail(_ id: String) async throws -> SeriesDetail {
        try await request("GET", "/api/series/\(id)")
    }

    /// Loads the family's starting list. It looks up every title, so it can take a little while.
    static func seed() async throws {
        struct Seeded: Decodable { let seeded: Bool }
        let _: Seeded = try await request("POST", "/api/seed", patient: true)
    }
}
