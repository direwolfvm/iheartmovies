import Foundation

// Mirrors web/lib/types.ts, the JSON contract shared with the web app.

enum MediaType: String, Codable, Hashable {
    case movie
    case tv
}

struct Season: Codable, Hashable, Identifiable {
    var seasonNumber: Int
    var name: String
    var episodeCount: Int
    var year: Int?
    var posterPath: String?
    var seen: Bool

    var id: Int { seasonNumber }
}

struct Title: Codable, Hashable, Identifiable {
    /// "movie-11" or "tv-655"
    var id: String
    var tmdbId: Int
    var mediaType: MediaType
    var title: String
    var overview: String
    var tagline: String
    var posterPath: String?
    var backdropPath: String?
    var releaseDate: String?
    var year: Int?
    var runtime: Int?
    var rating: String?
    var genres: [String]
    var holiday: Bool
    var seen: Bool
    var seenAt: String?
    var addedAt: String
    var seriesId: String?
    var seasons: [Season]

    /// Shows with several seasons get season bubbles; one-season shows act like movies.
    var hasSeasonBubbles: Bool { mediaType == .tv && seasons.count > 1 }

    var metaLine: String {
        var parts: [String] = []
        if let year { parts.append(String(year)) }
        if let rating, !rating.isEmpty { parts.append(rating) }
        if mediaType == .tv {
            if seasons.count > 1 { parts.append("\(seasons.count) seasons") }
        } else if let runtime, runtime > 0 {
            parts.append(runtime >= 60 ? "\(runtime / 60)h \(runtime % 60)m" : "\(runtime)m")
        }
        return parts.joined(separator: " · ")
    }
}

struct Series: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var tmdbCollectionId: Int?
}

struct Library: Codable, Hashable {
    var titles: [Title]
    var series: [Series]

    static let empty = Library(titles: [], series: [])
}

struct SearchResult: Codable, Hashable, Identifiable {
    var tmdbId: Int
    var mediaType: MediaType
    var title: String
    var year: Int?
    var overview: String
    var posterPath: String?
    var inLibrary: Bool

    var id: String { "\(mediaType.rawValue)-\(tmdbId)" }
}

struct SearchResponse: Codable {
    var results: [SearchResult]
}

struct SeriesDetail: Codable {
    var series: Series
    var missing: [SearchResult]
}

enum TMDBImage {
    static func poster(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        return URL(string: "https://image.tmdb.org/t/p/w342\(path)")
    }

    static func backdrop(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        return URL(string: "https://image.tmdb.org/t/p/w780\(path)")
    }
}
