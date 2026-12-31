import SwiftUI

@main
struct IHeartMoviesApp: App {
    @State private var store = LibraryStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
                .preferredColorScheme(.light)
                .tint(Theme.coral)
        }
    }
}
