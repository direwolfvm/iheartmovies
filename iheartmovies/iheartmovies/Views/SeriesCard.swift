import SwiftUI

/// A movie series (or a family of shows) drawn as one card: coloured header, then either a
/// filmstrip of posters or, when opened, a full row for each member.
struct SeriesCard: View {
    let group: SeriesGroup
    let expanded: Bool
    let onToggle: () -> Void
    let onOpenTitle: (Title) -> Void
    let onOpenSeries: () -> Void

    private var color: Color { Theme.seriesColor(group.series.id) }
    private var fraction: Double { group.total == 0 ? 0 : Double(group.seenCount) / Double(group.total) }

    var body: some View {
        VStack(spacing: 0) {
            header
            if expanded {
                VStack(spacing: 14) {
                    ForEach(group.members) { title in
                        TitleRow(title: title, onOpen: { onOpenTitle(title) })
                        if title.id != group.members.last?.id {
                            Rectangle().fill(Theme.line).frame(height: 1)
                        }
                    }
                }
                .padding(14)
            } else {
                filmstrip
            }
        }
        .cardBackground()
    }

    private var header: some View {
        HStack(spacing: 10) {
            Button(action: onToggle) {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(group.series.name)
                            .font(.fun(.title3, .heavy))
                            .foregroundStyle(Theme.ink)
                            .multilineTextAlignment(.leading)
                        HStack(spacing: 8) {
                            GeometryReader { geo in
                                ZStack(alignment: .leading) {
                                    Capsule().fill(Color.white.opacity(0.55))
                                    Capsule().fill(Theme.ink).frame(width: max(8, geo.size.width * fraction))
                                        .opacity(group.seenCount == 0 ? 0 : 1)
                                }
                            }
                            .frame(width: 72, height: 8)
                            Text(group.seenCount == group.total ? "All \(group.total) seen ⭐️" : "\(group.seenCount) of \(group.total) seen")
                                .font(.fun(.caption, .heavy))
                                .foregroundStyle(Theme.ink)
                        }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 16, weight: .black, design: .rounded))
                        .foregroundStyle(Theme.ink)
                        .rotationEffect(.degrees(expanded ? 180 : 0))
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(Color.white.opacity(0.5)))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityHint(expanded ? "Closes the series" : "Opens the series")

            Button(action: onOpenSeries) {
                Image(systemName: "ellipsis")
                    .font(.system(size: 16, weight: .black, design: .rounded))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(Color.white.opacity(0.5)))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("More about \(group.series.name)")
        }
        .padding(.leading, 16)
        .padding(.trailing, 12)
        .padding(.vertical, 12)
        .background(
            UnevenRoundedRectangle(
                topLeadingRadius: Theme.cardRadius,
                bottomLeadingRadius: 0,
                bottomTrailingRadius: 0,
                topTrailingRadius: Theme.cardRadius,
                style: .continuous
            )
            .fill(color)
        )
    }

    private var filmstrip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(group.members) { title in
                    Button {
                        onOpenTitle(title)
                    } label: {
                        PosterView(path: title.posterPath, width: 64, seen: title.seen, showBadge: true)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(title.title)\(title.seen ? ", seen" : "")")
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
        }
    }
}
