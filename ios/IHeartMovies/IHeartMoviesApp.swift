import SwiftUI

@main
struct IHeartMoviesApp: App {
    @State private var store = LibraryStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(Account.shared)
                .preferredColorScheme(.light)
                .tint(Theme.coral)
        }
    }
}
