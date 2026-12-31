import SwiftUI

struct SheetID: Identifiable, Hashable {
    let id: String
}

struct ContentView: View {
    @Environment(LibraryStore.self) private var store
    @Environment(Account.self) private var account
    @Environment(\.scenePhase) private var scenePhase

    @State private var status: StatusFilter = .toWatch
    @State private var kind: KindFilter = .all
    @State private var query = ""
    @State private var expanded: Set<String> = []
    @State private var detail: SheetID?
    @State private var seriesSheet: SheetID?
    @State private var showSettings = false
    @FocusState private var searchFocused: Bool

    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        ZStack(alignment: .top) {
            backdrop
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    header
                    searchPill
                    if searching {
                        SearchResultsView(query: query)
                    } else {
                        filters
                        list
                    }
                    footer
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
                .frame(maxWidth: 700)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await store.refresh() }
            // Keeps the clock and battery readable while cards scroll underneath.
            .overlay(alignment: .top) {
                GeometryReader { geo in
                    LinearGradient(
                        stops: [
                            .init(color: Theme.background.opacity(0.96), location: 0),
                            .init(color: Theme.background.opacity(0.9), location: 0.7),
                            .init(color: Theme.background.opacity(0), location: 1),
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                    .frame(height: geo.safeAreaInsets.top + 14)
                    .ignoresSafeArea(edges: .top)
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }

            if let message = store.message {
                Text(message)
                    .font(.fun(.subheadline, .heavy))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(Capsule().fill(Theme.ink))
                    .padding(.top, 8)
                    .padding(.horizontal, 16)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .accessibilityAddTraits(.isStaticText)
            }
        }
        .task { await store.refresh() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await store.refresh() } }
        }
        .sheet(item: $detail) { item in
            DetailSheet(titleID: item.id).environment(store)
        }
        .sheet(item: $seriesSheet) { item in
            SeriesSheet(seriesID: item.id).environment(store)
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet().environment(store).environment(account)
        }
    }

    // MARK: Pieces

    private var backdrop: some View {
        ZStack(alignment: .top) {
            Theme.background
            Circle().fill(Theme.sunshine.opacity(0.35)).frame(width: 260).blur(radius: 60).offset(x: -150, y: -120)
            Circle().fill(Theme.bubblegum.opacity(0.28)).frame(width: 240).blur(radius: 60).offset(x: 160, y: -100)
            Circle().fill(Theme.sky.opacity(0.18)).frame(width: 220).blur(radius: 70).offset(x: 20, y: 60)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }

    private var header: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 8) {
                    Text("I")
                    Image(systemName: "heart.fill").foregroundStyle(Theme.coral)
                    Text("Movies")
                }
                .font(.fun(.largeTitle, .black))
                .foregroundStyle(Theme.ink)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("I love movies")
                .accessibilityAddTraits(.isHeader)

                if store.hasLoaded {
                    Text("\(store.seenCount) seen · \(store.toGoCount) to go")
                        .font(.fun(.subheadline, .heavy))
                        .foregroundStyle(Theme.ink2)
                }
            }
            Spacer()
            Button {
                showSettings = true
            } label: {
                Image(systemName: "gearshape.fill")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(Theme.ink2)
                    .frame(width: 48, height: 48)
                    .background(Circle().fill(Color.white).shadow(color: Theme.ink.opacity(0.08), radius: 8, y: 3))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Settings")
        }
        .padding(.top, 8)
    }

    private var searchPill: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 18, weight: .heavy))
                .foregroundStyle(Theme.sky)
            TextField("Find a movie or show to add", text: $query)
                .font(.fun(.body, .bold))
                .foregroundStyle(Theme.ink)
                .focused($searchFocused)
                .submitLabel(.search)
                .autocorrectionDisabled()
            if !query.isEmpty {
                Button {
                    query = ""
                    searchFocused = false
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.system(size: 22))
                        .foregroundStyle(Theme.outline)
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .padding(.leading, 18)
        .padding(.trailing, query.isEmpty ? 18 : 4)
        .frame(minHeight: 56)
        .background(
            Capsule().fill(Color.white).shadow(color: Theme.ink.opacity(0.08), radius: 12, y: 5)
        )
        .overlay(Capsule().strokeBorder(searchFocused ? Theme.sky : Color.clear, lineWidth: 3))
    }

    private func statusColor(_ s: StatusFilter) -> Color {
        switch s {
        case .toWatch: Theme.sunshine
        case .seen: Theme.mint
        case .everything: Theme.bubblegum
        }
    }

    private var filters: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                ForEach(StatusFilter.allCases) { s in
                    Button {
                        withAnimation(.spring(response: 0.35, dampingFraction: 0.8)) { status = s }
                    } label: {
                        Text("\(s.emoji) \(s.label)")
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(Capsule().fill(status == s ? statusColor(s) : Color.clear))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(status == s ? .isSelected : [])
                }
            }
            .padding(5)
            .background(Capsule().fill(Color.white).shadow(color: Theme.ink.opacity(0.06), radius: 10, y: 4))

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(KindFilter.allCases) { k in
                        Button {
                            withAnimation(.spring(response: 0.35, dampingFraction: 0.8)) { kind = k }
                        } label: {
                            Text(k.label)
                                .font(.fun(.subheadline, .heavy))
                                .foregroundStyle(kind == k ? Color.white : Theme.ink)
                                .padding(.horizontal, 16)
                                .frame(minHeight: 44)
                                .background(Capsule().fill(kind == k ? Theme.ink : Color.white))
                                .overlay(Capsule().strokeBorder(kind == k ? Color.clear : Theme.line, lineWidth: 2))
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(kind == k ? .isSelected : [])
                    }
                }
                .padding(.vertical, 2)
            }
        }
    }

    @ViewBuilder
    private var list: some View {
        let items = Grouping.items(library: store.library, status: status, kind: kind, keep: store.lingering)
        if !store.hasLoaded {
            if store.loadFailed {
                emptyCard(
                    emoji: "🔌",
                    title: "Can't find our list",
                    text: "Check the internet connection, then try again. A grown-up can check the address in Settings.",
                    action: ("Try again", { Task { await store.refresh() } })
                )
            } else {
                HStack { Spacer(); ProgressView().controlSize(.large).tint(Theme.coral); Spacer() }
                    .padding(.vertical, 60)
            }
        } else if store.library.titles.isEmpty {
            if store.isSeeding {
                VStack(spacing: 12) {
                    ProgressView().controlSize(.large).tint(Theme.coral)
                    Text("Getting our movies ready…")
                        .font(.fun(.headline, .heavy))
                        .foregroundStyle(Theme.ink2)
                }
                .frame(maxWidth: .infinity)
                .padding(40)
                .cardBackground()
            } else {
                emptyCard(
                    emoji: "🎬",
                    title: "Our list is empty",
                    text: "Start with the family's list, or use the search box to add your first movie or show.",
                    action: ("Load our starting list", { Task { await store.loadStartingList() } })
                )
            }
        } else if items.isEmpty {
            switch status {
            case .toWatch:
                emptyCard(emoji: "🎉", title: "All caught up!", text: "Use the search box to find something new to watch.", action: nil)
            case .seen:
                emptyCard(emoji: "🍿", title: "Nothing crossed off yet", text: "Tap the round check when you finish something.", action: nil)
            case .everything:
                emptyCard(emoji: "🎬", title: "Nothing here yet", text: "Use the search box to add your first movie or show.", action: nil)
            }
        } else {
            ForEach(items) { item in
                switch item {
                case .single(let title, let seriesName):
                    TitleRow(title: title, seriesName: seriesName, onOpen: { detail = SheetID(id: title.id) })
                        .padding(14)
                        .cardBackground()
                        .transition(.asymmetric(insertion: .opacity, removal: .scale(scale: 0.9).combined(with: .opacity)))
                case .group(let group):
                    SeriesCard(
                        group: group,
                        expanded: expanded.contains(group.id),
                        onToggle: {
                            withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) {
                                if expanded.contains(group.id) { expanded.remove(group.id) } else { expanded.insert(group.id) }
                            }
                        },
                        onOpenTitle: { detail = SheetID(id: $0.id) },
                        onOpenSeries: { seriesSheet = SheetID(id: group.id) }
                    )
                    .transition(.opacity)
                }
            }
        }
    }

    private func emptyCard(emoji: String, title: String, text: String, action: (String, () -> Void)?) -> some View {
        VStack(spacing: 10) {
            Text(emoji).font(.system(size: 56))
            Text(title).font(.fun(.title2, .heavy)).foregroundStyle(Theme.ink)
            Text(text)
                .font(.system(.body, design: .rounded))
                .foregroundStyle(Theme.ink2)
                .multilineTextAlignment(.center)
            if let action {
                Button(action.0, action: action.1)
                    .buttonStyle(BigButtonStyle(color: Theme.sunshine))
                    .padding(.top, 6)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(28)
        .cardBackground()
    }

    private var footer: some View {
        Text("This product uses the TMDB API but is not endorsed or certified by TMDB.")
            .font(.system(.caption2, design: .rounded))
            .foregroundStyle(Theme.ink2)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.top, 12)
    }
}
