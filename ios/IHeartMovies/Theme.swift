import SwiftUI

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

enum Theme {
    static let background = Color(hex: 0xFFFCF5)
    static let card = Color.white
    static let ink = Color(hex: 0x1F2A44)
    static let ink2 = Color(hex: 0x5B6785)
    static let line = Color(hex: 0xE6EAF4)
    static let outline = Color(hex: 0xC9D1E3)

    static let sky = Color(hex: 0x2FA8F5)
    static let sunshine = Color(hex: 0xFFC83D)
    static let coral = Color(hex: 0xFF6B5E)
    static let mint = Color(hex: 0x22C58B)
    static let grape = Color(hex: 0x8E6BFF)
    static let bubblegum = Color(hex: 0xFF85C0)
    static let tangerine = Color(hex: 0xFF9838)

    /// Same order as `ACCENTS` in web/lib/grouping.ts.
    static let accents: [Color] = [sky, coral, mint, grape, tangerine, bubblegum, sunshine]

    /// The same series always gets the same colour, and the same one as on the web
    /// (this mirrors `accentFor` in web/lib/grouping.ts).
    static func seriesColor(_ id: String) -> Color {
        var hash: UInt32 = 0
        for unit in id.utf16 { hash = (hash &* 31) &+ UInt32(unit) }
        return accents[Int(hash % UInt32(accents.count))]
    }

    static let cardRadius: CGFloat = 24
}

extension Font {
    /// Rounded system font that still follows the reader's text-size setting.
    static func fun(_ style: Font.TextStyle, _ weight: Font.Weight = .bold) -> Font {
        .system(style, design: .rounded).weight(weight)
    }
}

extension View {
    func cardBackground(radius: CGFloat = Theme.cardRadius) -> some View {
        background(
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .fill(Theme.card)
                .shadow(color: Theme.ink.opacity(0.08), radius: 14, x: 0, y: 6)
        )
    }
}

/// A small rounded label, e.g. a series name, "Movie" or a genre.
struct Chip: View {
    let text: String
    var color: Color = Theme.sky
    var filled = false

    var body: some View {
        Text(text)
            .font(.fun(.caption, .heavy))
            .lineLimit(1)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .foregroundStyle(Theme.ink)
            .background(Capsule().fill(color.opacity(filled ? 1 : 0.22)))
    }
}

/// Big, bouncy button used for the main actions.
struct BigButtonStyle: ButtonStyle {
    var color: Color = Theme.mint
    var foreground: Color = Theme.ink

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.fun(.headline, .heavy))
            .foregroundStyle(foreground)
            .padding(.horizontal, 18)
            .frame(minHeight: 48)
            .background(Capsule().fill(color))
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.6), value: configuration.isPressed)
    }
}
