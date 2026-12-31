import Foundation

enum StatusFilter: String, CaseIterable, Identifiable {
    case toWatch
    case seen
    case everything

    var id: String { rawValue }

    var label: String {
        switch self {
        case .toWatch: "To watch"
        case .seen: "Seen"
        case .everything: "Everything"
        }
    }

    var emoji: String {
        switch self {
        case .toWatch: "🍿"
        case .seen: "⭐️"
        case .everything: "🌈"
        }
    }
}

enum KindFilter: String, CaseIterable, Identifiable {
    case all
    case movies
    case tv
    case holiday

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: "All"
        case .movies: "🎬 Movies"
        case .tv: "📺 TV"
        case .holiday: "🎄 Holiday"
        }
    }
}

struct SeriesGroup: Identifiable {
    let series: Series
    /// Members that pass the current filters, in release order.
    let members: [Title]
    /// Progress counts the whole series, not just what the filters show.
    let seenCount: Int
    let total: Int

    var id: String { series.id }
}

enum ListItem: Identifiable {
    case single(Title, seriesName: String?)
    case group(SeriesGroup)

    var id: String {
        switch self {
        case .single(let title, _): "title:\(title.id)"
        case .group(let group): "series:\(group.id)"
        }
    }

    var sortKey: String {
        switch self {
        case .single(let title, _): Grouping.sortKey(title.title)
        case .group(let group): Grouping.sortKey(group.series.name)
        }
    }
}

enum Grouping {
    /// Alphabetical, ignoring a leading "The ".
    static func sortKey(_ name: String) -> String {
        let lower = name.lowercased().trimmingCharacters(in: .whitespaces)
        return lower.hasPrefix("the ") ? String(lower.dropFirst(4)) : lower
    }

    static func byRelease(_ a: Title, _ b: Title) -> Bool {
        let da = a.releaseDate ?? "9999", db = b.releaseDate ?? "9999"
        return da == db ? a.title < b.title : da < db
    }

    static func passes(_ title: Title, status: StatusFilter, kind: KindFilter, keep: Set<String>) -> Bool {
        switch kind {
        case .all: break
        case .movies: if title.mediaType != .movie { return false }
        case .tv: if title.mediaType != .tv { return false }
        case .holiday: if !title.holiday { return false }
        }
        if keep.contains(title.id) { return true }
        switch status {
        case .toWatch: return !title.seen
        case .seen: return title.seen
        case .everything: return true
        }
    }

    /// Filters first, then draws a series as a group once it has two or more members in the
    /// whole library. Groups and single rows are interleaved alphabetically.
    static func items(library: Library, status: StatusFilter, kind: KindFilter, keep: Set<String> = []) -> [ListItem] {
        var bySeries: [String: [Title]] = [:]
        for title in library.titles {
            if let sid = title.seriesId { bySeries[sid, default: []].append(title) }
        }
        let seriesByID = Dictionary(library.series.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })

        var items: [ListItem] = []
        var groupMembers: [String: [Title]] = [:]

        for title in library.titles where passes(title, status: status, kind: kind, keep: keep) {
            if let sid = title.seriesId, let series = seriesByID[sid] {
                if (bySeries[sid]?.count ?? 0) >= 2 {
                    groupMembers[sid, default: []].append(title)
                } else {
                    items.append(.single(title, seriesName: series.name))
                }
            } else {
                items.append(.single(title, seriesName: nil))
            }
        }

        for (sid, members) in groupMembers {
            guard let series = seriesByID[sid], let all = bySeries[sid] else { continue }
            items.append(.group(SeriesGroup(
                series: series,
                members: members.sorted { byRelease($0, $1) },
                seenCount: all.filter(\.seen).count,
                total: all.count
            )))
        }

        return items.sorted { a, b in
            a.sortKey == b.sortKey ? a.id < b.id : a.sortKey < b.sortKey
        }
    }
}
