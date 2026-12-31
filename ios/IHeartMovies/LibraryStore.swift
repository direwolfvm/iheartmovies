import Foundation
import Observation
import SwiftUI

/// The family's list, kept in step with the server. Changes show at once and are
/// rolled back with a friendly message if the server can't be reached.
@MainActor
@Observable
final class LibraryStore {
    private(set) var library = Library.empty
    private(set) var hasLoaded = false
    private(set) var isLoading = false
    private(set) var loadFailed = false
    private(set) var isSeeding = false
    /// Titles in the middle of being added, by "movie-11" style id.
    private(set) var adding: Set<String> = []
    /// Titles that were just crossed off (or un-crossed) and should stay on screen for a
    /// moment so the celebration is visible before the filter hides them.
    private(set) var lingering: Set<String> = []
    var message: String?

    private var messageTask: Task<Void, Never>?
    private var lingerTasks: [String: Task<Void, Never>] = [:]

    // MARK: Reading

    func title(_ id: String) -> Title? {
        library.titles.first { $0.id == id }
    }

    func series(_ id: String?) -> Series? {
        guard let id else { return nil }
        return library.series.first { $0.id == id }
    }

    func members(of seriesID: String) -> [Title] {
        library.titles.filter { $0.seriesId == seriesID }.sorted(by: Grouping.byRelease)
    }

    func contains(_ id: String) -> Bool {
        library.titles.contains { $0.id == id }
    }

    var seenCount: Int { library.titles.filter(\.seen).count }
    var toGoCount: Int { library.titles.count - seenCount }

    // MARK: Loading

    func refresh() async {
        isLoading = true
        // A first load that failed before gets its spinner back while we try again.
        if !hasLoaded { loadFailed = false }
        defer { isLoading = false }
        do {
            let fresh = try await API.library()
            withAnimation(.snappy) { library = fresh }
            hasLoaded = true
            loadFailed = false
        } catch is CancellationError {
            // A newer refresh replaced this one.
        } catch {
            loadFailed = true
            if hasLoaded { show(error) }
        }
    }

    /// Forgets the list, e.g. after signing out or pointing the app at another server.
    func reset() {
        library = .empty
        hasLoaded = false
        loadFailed = false
        adding = []
        lingering = []
        message = nil
    }

    /// Fills an empty list with the family's starting titles, then reloads.
    func loadStartingList() async {
        guard !isSeeding else { return }
        isSeeding = true
        defer { isSeeding = false }
        do {
            try await API.seed()
            await refresh()
        } catch {
            show(error)
        }
    }

    // MARK: Changing

    func setSeen(_ title: Title, seen: Bool) {
        linger(title.id)
        mutate(
            local: { library in
                guard let i = library.titles.firstIndex(where: { $0.id == title.id }) else { return }
                library.titles[i].seen = seen
                for s in library.titles[i].seasons.indices { library.titles[i].seasons[s].seen = seen }
            },
            remote: { try await API.update(title.id, seen: seen) }
        )
    }

    func setSeason(_ title: Title, season: Int, seen: Bool) {
        linger(title.id)
        mutate(
            local: { library in
                guard let i = library.titles.firstIndex(where: { $0.id == title.id }),
                      let s = library.titles[i].seasons.firstIndex(where: { $0.seasonNumber == season })
                else { return }
                library.titles[i].seasons[s].seen = seen
                library.titles[i].seen = library.titles[i].seasons.allSatisfy(\.seen)
            },
            remote: { try await API.setSeason(title.id, season: season, seen: seen) }
        )
    }

    func setHoliday(_ title: Title, holiday: Bool) {
        mutate(
            local: { library in
                guard let i = library.titles.firstIndex(where: { $0.id == title.id }) else { return }
                library.titles[i].holiday = holiday
            },
            remote: { try await API.update(title.id, holiday: holiday) }
        )
    }

    func remove(_ title: Title) {
        mutate(
            local: { library in library.titles.removeAll { $0.id == title.id } },
            remote: { try await API.remove(title.id) }
        )
    }

    func add(_ result: SearchResult, seen: Bool) {
        guard !adding.contains(result.id) else { return }
        adding.insert(result.id)
        Task {
            defer { adding.remove(result.id) }
            do {
                let fresh = try await API.add(tmdbId: result.tmdbId, mediaType: result.mediaType, seen: seen)
                withAnimation(.snappy) { library = fresh }
            } catch {
                show(error)
            }
        }
    }

    private func mutate(local: (inout Library) -> Void, remote: @escaping () async throws -> Library) {
        let before = library
        withAnimation(.spring(response: 0.4, dampingFraction: 0.8)) { local(&library) }
        Task {
            do {
                let fresh = try await remote()
                withAnimation(.snappy) { library = fresh }
            } catch {
                withAnimation(.snappy) { library = before }
                show(error)
                await refresh()
            }
        }
    }

    private func linger(_ id: String) {
        lingering.insert(id)
        lingerTasks[id]?.cancel()
        lingerTasks[id] = Task {
            try? await Task.sleep(for: .seconds(1.4))
            guard !Task.isCancelled else { return }
            withAnimation(.spring(response: 0.45, dampingFraction: 0.85)) { _ = lingering.remove(id) }
            lingerTasks[id] = nil
        }
    }

    private func show(_ error: Error) {
        if error is CancellationError { return }
        let text = (error as? APIError)?.message ?? "Something went wrong."
        withAnimation(.snappy) { message = "Oops! \(text)" }
        messageTask?.cancel()
        messageTask = Task {
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled else { return }
            withAnimation(.snappy) { message = nil }
        }
    }
}
