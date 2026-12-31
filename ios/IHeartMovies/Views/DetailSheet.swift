import SwiftUI

/// Everything about one movie or show.
struct DetailSheet: View {
    @Environment(LibraryStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let titleID: String

    @State private var confirmRemove = false
    @State private var burst = 0

    var body: some View {
        Group {
            if let title = store.title(titleID) {
                content(title)
            } else {
                Color.clear.onAppear { dismiss() }
            }
        }
        .background(Theme.background.ignoresSafeArea())
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.light)
    }

    private func content(_ title: Title) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                hero(title)

                VStack(alignment: .leading, spacing: 18) {
                    FlowLayout(spacing: 6) {
                        Chip(
                            text: title.mediaType == .movie ? "🎬 Movie" : "📺 TV",
                            color: title.mediaType == .movie ? Theme.tangerine : Theme.grape
                        )
                        if let series = store.series(title.seriesId) {
                            Chip(text: "Series: \(series.name)", color: Theme.seriesColor(series.id), filled: true)
                        }
                        ForEach(title.genres, id: \.self) { genre in
                            Chip(text: genre, color: Theme.sky)
                        }
                    }

                    Button {
                        if !title.seen { burst += 1 }
                        store.setSeen(title, seen: !title.seen)
                    } label: {
                        Label(
                            title.seen ? "We watched it!" : "Not yet · tap when we've watched it",
                            systemImage: title.seen ? "checkmark.circle.fill" : "circle"
                        )
                        .frame(maxWidth: .infinity, minHeight: 56)
                    }
                    .buttonStyle(BigButtonStyle(color: title.seen ? Theme.mint : Theme.sunshine))
                    .overlay { ConfettiBurst(trigger: burst) }
                    .sensoryFeedback(.success, trigger: burst)
                    .accessibilityHint(title.seen ? "Marks it as not seen yet" : "Crosses it off")

                    if !title.overview.isEmpty {
                        Text(title.overview)
                            .font(.system(.body, design: .rounded))
                            .foregroundStyle(Theme.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    if title.mediaType == .tv && !title.seasons.isEmpty {
                        seasons(title)
                    }

                    Toggle(isOn: Binding(
                        get: { title.holiday },
                        set: { store.setHoliday(title, holiday: $0) }
                    )) {
                        Text("🎄 Holiday favorite")
                            .font(.fun(.headline, .heavy))
                            .foregroundStyle(Theme.ink)
                    }
                    .tint(Theme.mint)
                    .padding(16)
                    .cardBackground(radius: 20)

                    Button(role: .destructive) {
                        confirmRemove = true
                    } label: {
                        Label("Remove from our list", systemImage: "trash")
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.coral)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .confirmationDialog("Remove \(title.title) from our list?", isPresented: $confirmRemove, titleVisibility: .visible) {
                        Button("Remove", role: .destructive) {
                            store.remove(title)
                            dismiss()
                        }
                        Button("Keep it", role: .cancel) {}
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 28)
            }
        }
    }

    private func hero(_ title: Title) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Color(Theme.line)
                .frame(height: 210)
                .overlay {
                    AsyncImage(url: TMDBImage.backdrop(title.backdropPath)) { phase in
                        if case .success(let image) = phase {
                            image.resizable().aspectRatio(contentMode: .fill)
                        } else {
                            LinearGradient(colors: [Theme.sky.opacity(0.5), Theme.bubblegum.opacity(0.5)], startPoint: .topLeading, endPoint: .bottomTrailing)
                        }
                    }
                    .accessibilityHidden(true)
                }
                .clipped()
                .overlay(alignment: .bottom) {
                    LinearGradient(colors: [Theme.background.opacity(0), Theme.background], startPoint: .top, endPoint: .bottom)
                        .frame(height: 70)
                }
                .overlay(alignment: .topTrailing) {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 15, weight: .black))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 44, height: 44)
                            .background(Circle().fill(.white.opacity(0.92)))
                    }
                    .buttonStyle(.plain)
                    .padding(14)
                    .accessibilityLabel("Close")
                }

            HStack(alignment: .bottom, spacing: 14) {
                PosterView(path: title.posterPath, width: 104, seen: false)
                    .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white, lineWidth: 4))
                    .shadow(color: Theme.ink.opacity(0.18), radius: 10, y: 5)
                VStack(alignment: .leading, spacing: 4) {
                    Text(title.title)
                        .font(.fun(.title2, .black))
                        .foregroundStyle(Theme.ink)
                        .strikethrough(title.seen, color: Theme.coral)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    if !title.metaLine.isEmpty {
                        Text(title.metaLine)
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.ink2)
                    }
                    if !title.tagline.isEmpty {
                        Text(title.tagline)
                            .font(.system(.subheadline, design: .rounded).italic())
                            .foregroundStyle(Theme.ink2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 20)
            .padding(.top, -56)
        }
    }

    private func seasons(_ title: Title) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Seasons")
                .font(.fun(.headline, .heavy))
                .foregroundStyle(Theme.ink)
                .padding(.bottom, 8)
            ForEach(title.seasons) { season in
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(season.name)
                            .font(.fun(.body, .heavy))
                            .foregroundStyle(season.seen ? Theme.ink2 : Theme.ink)
                            .strikethrough(season.seen, color: Theme.coral)
                        Text([season.year.map(String.init), "\(season.episodeCount) episodes"].compactMap { $0 }.joined(separator: " · "))
                            .font(.fun(.caption, .bold))
                            .foregroundStyle(Theme.ink2)
                    }
                    Spacer()
                    CheckButton(seen: season.seen, size: 46, label: season.name) {
                        store.setSeason(title, season: season.seasonNumber, seen: !season.seen)
                    }
                }
                .padding(.vertical, 8)
                if season.id != title.seasons.last?.id {
                    Rectangle().fill(Theme.line).frame(height: 1)
                }
            }
        }
        .padding(16)
        .cardBackground(radius: 20)
    }
}
