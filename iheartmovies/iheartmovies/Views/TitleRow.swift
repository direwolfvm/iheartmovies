import SwiftUI

/// One movie or show: poster, details and the round check button.
struct TitleRow: View {
    @Environment(LibraryStore.self) private var store
    let title: Title
    var seriesName: String? = nil
    let onOpen: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 12) {
                Button(action: onOpen) {
                    HStack(alignment: .top, spacing: 12) {
                        PosterView(path: title.posterPath, width: 72, seen: title.seen)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(title.title)
                                .font(.fun(.headline, .heavy))
                                .foregroundStyle(title.seen ? Theme.ink2 : Theme.ink)
                                .strikethrough(title.seen, color: Theme.coral)
                                .multilineTextAlignment(.leading)
                                .lineLimit(3)
                            if !title.metaLine.isEmpty {
                                Text(title.metaLine)
                                    .font(.fun(.caption, .bold))
                                    .foregroundStyle(Theme.ink2)
                            }
                            if !title.overview.isEmpty {
                                Text(title.overview)
                                    .font(.system(.footnote, design: .rounded))
                                    .foregroundStyle(Theme.ink2)
                                    .multilineTextAlignment(.leading)
                                    .lineLimit(2)
                            }
                            if seriesName != nil || title.holiday || title.mediaType == .tv {
                                HStack(spacing: 6) {
                                    if title.mediaType == .tv { Chip(text: "📺 TV", color: Theme.grape) }
                                    if title.holiday { Chip(text: "🎄 Holiday", color: Theme.mint) }
                                    if let seriesName { Chip(text: seriesName, color: Theme.sky) }
                                }
                                .padding(.top, 2)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityHint("Shows details")

                CheckButton(seen: title.seen, label: title.title) {
                    store.setSeen(title, seen: !title.seen)
                }
            }
            if title.hasSeasonBubbles {
                SeasonBubbles(title: title)
            }
        }
    }
}
