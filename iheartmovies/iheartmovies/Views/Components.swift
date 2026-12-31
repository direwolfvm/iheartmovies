import SwiftUI

struct PosterView: View {
    let path: String?
    var width: CGFloat = 72
    var seen = false
    var showBadge = false

    var body: some View {
        AsyncImage(url: TMDBImage.poster(path)) { phase in
            switch phase {
            case .success(let image):
                image.resizable().aspectRatio(contentMode: .fill)
            default:
                ZStack {
                    Theme.line
                    Text("🎬").font(.system(size: width * 0.4))
                }
            }
        }
        .frame(width: width, height: width * 1.5)
        .clipShape(RoundedRectangle(cornerRadius: width * 0.16, style: .continuous))
        .saturation(seen ? 0.55 : 1)
        .opacity(seen ? 0.7 : 1)
        .overlay(alignment: .bottomTrailing) {
            if showBadge && seen {
                Image(systemName: "checkmark")
                    .font(.system(size: width * 0.2, weight: .black, design: .rounded))
                    .foregroundStyle(.white)
                    .padding(width * 0.09)
                    .background(Circle().fill(Theme.mint))
                    .overlay(Circle().stroke(.white, lineWidth: 2))
                    .offset(x: 4, y: 4)
            }
        }
        .accessibilityHidden(true)
    }
}

/// The big round "we watched it" button.
struct CheckButton: View {
    let seen: Bool
    var size: CGFloat = 52
    var label = "this"
    let action: () -> Void

    @State private var burst = 0

    var body: some View {
        Button {
            if !seen { burst += 1 }
            action()
        } label: {
            ZStack {
                Circle().fill(seen ? Theme.mint : Color.white)
                Circle().strokeBorder(seen ? Theme.mint : Theme.outline, lineWidth: 3)
                Image(systemName: "checkmark")
                    .font(.system(size: size * 0.42, weight: .black, design: .rounded))
                    .foregroundStyle(seen ? Color.white : Theme.outline)
            }
            .frame(width: size, height: size)
            .scaleEffect(seen ? 1.0 : 0.92)
            .animation(.spring(response: 0.35, dampingFraction: 0.45), value: seen)
            .overlay { ConfettiBurst(trigger: burst) }
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.success, trigger: burst)
        .accessibilityLabel(seen ? "Seen \(label). Tap to un-cross it" : "Cross off \(label)")
        // The checkmark symbol makes SwiftUI report "selected" even when nothing is crossed off.
        .accessibilityRemoveTraits(seen ? [] : .isSelected)
        .accessibilityAddTraits(seen ? .isSelected : [])
    }
}

/// A little pop of stars and dots when something is crossed off.
struct ConfettiBurst: View {
    let trigger: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if trigger > 0 && !reduceMotion {
                Particles().id(trigger)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private struct Piece: Identifiable {
        let id: Int
        let angle: Double
        let distance: CGFloat
        let color: Color
        let symbol: String
        let size: CGFloat
        let spin: Double
    }

    private struct Particles: View {
        @State private var go = false
        @State private var pieces: [Piece] = (0..<14).map { i in
            Piece(
                id: i,
                angle: Double(i) / 14 * 2 * .pi + Double.random(in: -0.2...0.2),
                distance: CGFloat.random(in: 46...78),
                color: Theme.accents[i % Theme.accents.count],
                symbol: i % 3 == 0 ? "circle.fill" : (i % 3 == 1 ? "star.fill" : "heart.fill"),
                size: CGFloat.random(in: 9...16),
                spin: Double.random(in: -180...180)
            )
        }

        var body: some View {
            ZStack {
                ForEach(pieces) { piece in
                    Image(systemName: piece.symbol)
                        .font(.system(size: piece.size))
                        .foregroundStyle(piece.color)
                        .rotationEffect(.degrees(go ? piece.spin : 0))
                        .offset(
                            x: go ? cos(piece.angle) * piece.distance : 0,
                            y: go ? sin(piece.angle) * piece.distance : 0
                        )
                        .scaleEffect(go ? 1 : 0.3)
                        .opacity(go ? 0 : 1)
                }
            }
            .onAppear {
                withAnimation(.easeOut(duration: 0.8)) { go = true }
            }
        }
    }
}

/// Numbered bubbles, one per season.
struct SeasonBubbles: View {
    @Environment(LibraryStore.self) private var store
    let title: Title

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(title.seasons) { season in
                    Button {
                        store.setSeason(title, season: season.seasonNumber, seen: !season.seen)
                    } label: {
                        Text("\(season.seasonNumber)")
                            .font(.fun(.headline, .heavy))
                            .foregroundStyle(season.seen ? Color.white : Theme.ink)
                            .frame(width: 44, height: 44)
                            .background(Circle().fill(season.seen ? Theme.mint : Color.white))
                            .overlay(Circle().strokeBorder(season.seen ? Theme.mint : Theme.outline, lineWidth: 3))
                            .scaleEffect(season.seen ? 1 : 0.94)
                            .animation(.spring(response: 0.3, dampingFraction: 0.5), value: season.seen)
                    }
                    .buttonStyle(.plain)
                    .sensoryFeedback(.selection, trigger: season.seen)
                    .accessibilityLabel("\(season.name), \(season.seen ? "seen" : "not seen yet")")
                    .accessibilityAddTraits(season.seen ? .isSelected : [])
                }
            }
            .padding(.vertical, 2)
            .padding(.horizontal, 1)
        }
    }
}

/// Wraps its children onto as many lines as they need.
struct FlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? rows.width, height: rows.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = arrange(bounds.width, subviews)
        for (index, point) in rows.points.enumerated() {
            subviews[index].place(at: CGPoint(x: bounds.minX + point.x, y: bounds.minY + point.y), proposal: .unspecified)
        }
    }

    private func arrange(_ maxWidth: CGFloat, _ subviews: Subviews) -> (points: [CGPoint], width: CGFloat, height: CGFloat) {
        var points: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, width: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > maxWidth {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            points.append(CGPoint(x: x, y: y))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
            width = max(width, x - spacing)
        }
        return (points, width, y + rowHeight)
    }
}
