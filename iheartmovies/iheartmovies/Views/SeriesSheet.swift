import SwiftUI

/// A whole series: what's on our list, plus other parts TMDB knows about that we could add.
struct SeriesSheet: View {
    @Environment(LibraryStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let seriesID: String

    @State private var missing: [SearchResult] = []
    @State private var loading = true
    @State private var detail: SheetID?

    var body: some View {
        let series = store.series(seriesID)
        let members = store.members(of: seriesID)
        let seen = members.filter(\.seen).count

        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(series?.name ?? "Series")
                            .font(.fun(.title, .black))
                            .foregroundStyle(Theme.ink)
                            .accessibilityAddTraits(.isHeader)
                        Text(seen == members.count ? "All \(members.count) seen ⭐️" : "\(seen) of \(members.count) seen")
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.ink)
                    }
                    Spacer()
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 15, weight: .black))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 44, height: 44)
                            .background(Circle().fill(.white.opacity(0.7)))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Close")
                }
                .padding(18)
                .background(RoundedRectangle(cornerRadius: Theme.cardRadius, style: .continuous).fill(Theme.seriesColor(seriesID)))

                if !members.isEmpty {
                    Text("On our list")
                        .font(.fun(.headline, .heavy))
                        .foregroundStyle(Theme.ink2)
                    VStack(spacing: 14) {
                        ForEach(members) { title in
                            TitleRow(title: title, onOpen: { detail = SheetID(id: title.id) })
                            if title.id != members.last?.id {
                                Rectangle().fill(Theme.line).frame(height: 1)
                            }
                        }
                    }
                    .padding(14)
                    .cardBackground()
                }

                if loading {
                    HStack { Spacer(); ProgressView().tint(Theme.coral); Spacer() }.padding(.vertical, 12)
                } else if !missing.filter({ !store.contains($0.id) }).isEmpty {
                    Text("More in this series")
                        .font(.fun(.headline, .heavy))
                        .foregroundStyle(Theme.ink2)
                    ForEach(missing.filter { !store.contains($0.id) }) { part in
                        AddableRow(result: part)
                            .padding(14)
                            .cardBackground()
                    }
                }
            }
            .padding(18)
        }
        .background(Theme.background.ignoresSafeArea())
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.light)
        .task {
            defer { loading = false }
            if let found = try? await API.seriesDetail(seriesID) { missing = found.missing }
        }
        .sheet(item: $detail) { item in
            DetailSheet(titleID: item.id).environment(store)
        }
        .onChange(of: members.isEmpty) { _, empty in
            if empty { dismiss() }
        }
    }
}
