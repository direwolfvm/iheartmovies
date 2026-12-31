import Foundation

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// Talks to the I ♥ Movies web server. The address is set in Settings.
enum API {
    static let serverKey = "serverURL"
    static let defaultServer = "http://127.0.0.1:8710"

    static var server: String {
        let saved = UserDefaults.standard.string(forKey: serverKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return saved.isEmpty ? defaultServer : saved
    }

    private static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 15
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    private struct Failure: Decodable { let error: String }

    private static func request<T: Decodable>(
        _ method: String,
        _ path: String,
        query: [URLQueryItem] = [],
        body: [String: Any]? = nil,
        server override: String? = nil
    ) async throws -> T {
        var base = override ?? server
        while base.hasSuffix("/") { base.removeLast() }
        guard var components = URLComponents(string: base + path), components.host != nil else {
            throw APIError(message: "The server address doesn't look right.")
        }
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw APIError(message: "The server address doesn't look right.") }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: req)
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw APIError(message: "Can't reach the movie list right now.")
        }
        guard let http = response as? HTTPURLResponse else {
            throw APIError(message: "Can't reach the movie list right now.")
        }
        guard (200..<300).contains(http.statusCode) else {
            let detail = (try? JSONDecoder().decode(Failure.self, from: data))?.error
            throw APIError(message: detail ?? "The server said no (\(http.statusCode)).")
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError(message: "The server sent something unexpected.")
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
}
