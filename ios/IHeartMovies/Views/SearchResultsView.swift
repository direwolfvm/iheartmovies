import SwiftUI

/// Looks a title up on TMDB a moment after typing stops.
struct SearchResultsView: View {
    let query: String

    @State private var results: [SearchResult] = []
    @State private var loading = true
    @State private var failure: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if loading && results.isEmpty {
                HStack { Spacer(); ProgressView().controlSize(.large).tint(Theme.sky); Spacer() }
                    .padding(.vertical, 40)
            } else if let failure {
                Text(failure)
                    .font(.fun(.body, .bold))
                    .foregroundStyle(Theme.ink2)
                    .frame(maxWidth: .infinity)
                    .padding(28)
                    .cardBackground()
            } else if results.isEmpty {
                VStack(spacing: 8) {
                    Text("🔍").font(.system(size: 48))
                    Text("Nothing found for “\(query.trimmingCharacters(in: .whitespaces))”")
                        .font(.fun(.headline, .heavy))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(28)
                .cardBackground()
            } else {
                ForEach(results) { result in
                    AddableRow(result: result)
                        .padding(14)
                        .cardBackground()
                }
            }
        }
        .task(id: query) {
            loading = true
            // Wait for a pause in typing before asking.
            try? await Task.sleep(for: .milliseconds(350))
            guard !Task.isCancelled else { return }
            do {
                let found = try await API.search(query.trimmingCharacters(in: .whitespaces))
                guard !Task.isCancelled else { return }
                results = found
                failure = nil
            } catch is CancellationError {
                return
            } catch {
                failure = (error as? APIError)?.message ?? "Search isn't working right now."
            }
            loading = false
        }
    }
}

/// A TMDB result with "Want to see" and "Seen it" buttons. Used by search and the series sheet.
struct AddableRow: View {
    @Environment(LibraryStore.self) private var store
    let result: SearchResult

    private var onList: Bool { result.inLibrary || store.contains(result.id) }
    private var busy: Bool { store.adding.contains(result.id) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                PosterView(path: result.posterPath, width: 64)
                VStack(alignment: .leading, spacing: 5) {
                    Text(result.title)
                        .font(.fun(.headline, .heavy))
                        .foregroundStyle(Theme.ink)
                        .lineLimit(3)
                    HStack(spacing: 6) {
                        Chip(
                            text: result.mediaType == .movie ? "🎬 Movie" : "📺 TV",
                            color: result.mediaType == .movie ? Theme.tangerine : Theme.grape
                        )
                        if let year = result.year {
                            Text(String(year)).font(.fun(.caption, .heavy)).foregroundStyle(Theme.ink2)
                        }
                    }
                    if !result.overview.isEmpty {
                        Text(result.overview)
                            .font(.system(.footnote, design: .rounded))
                            .foregroundStyle(Theme.ink2)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 0)
            }
            if onList {
                Label("On our list", systemImage: "checkmark.circle.fill")
                    .font(.fun(.subheadline, .heavy))
                    .foregroundStyle(Theme.mint)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(Capsule().fill(Theme.mint.opacity(0.14)))
            } else if busy {
                HStack { Spacer(); ProgressView().tint(Theme.coral); Spacer() }.frame(minHeight: 48)
            } else {
                HStack(spacing: 10) {
                    Button {
                        store.add(result, seen: false)
                    } label: {
                        Label("Want to see", systemImage: "plus").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(BigButtonStyle(color: Theme.sunshine))
                    .accessibilityLabel("Want to see \(result.title)")

                    Button {
                        store.add(result, seen: true)
                    } label: {
                        Label("Seen it", systemImage: "checkmark").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(BigButtonStyle(color: Theme.mint.opacity(0.3)))
                    .accessibilityLabel("Already seen \(result.title)")
                    .accessibilityRemoveTraits(.isSelected)
                }
            }
        }
    }
}
