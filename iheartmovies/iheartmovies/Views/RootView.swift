import SwiftUI

/// Chooses between the list, the sign-in screen and the "not allowed" screen.
struct RootView: View {
    @Environment(Account.self) private var account
    @Environment(LibraryStore.self) private var store

    var body: some View {
        Group {
            switch account.phase {
            case .ready:
                ContentView()
            case .signedOut:
                AuthView()
            case .forbidden(let message):
                NotAllowedView(message: message)
            }
        }
        .animation(.snappy, value: account.phase)
        .onChange(of: account.phase) { _, phase in
            // Nothing from one account's list should linger on screen for the next.
            if phase == .signedOut { store.reset() }
        }
    }
}

/// Signed in, but the server said no: the email is not verified yet, or it is not on
/// the family's list.
struct NotAllowedView: View {
    @Environment(Account.self) private var account
    @Environment(LibraryStore.self) private var store
    let message: String
    @State private var busy = false
    @State private var showSettings = false

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            VStack(spacing: 14) {
                Text("🔒").font(.system(size: 56))
                Text("Not quite yet")
                    .font(.fun(.title2, .heavy))
                    .foregroundStyle(Theme.ink)
                Text(message)
                    .font(.system(.body, design: .rounded))
                    .foregroundStyle(Theme.ink2)
                    .multilineTextAlignment(.center)
                if let email = account.session?.email {
                    Text("Signed in as \(email)")
                        .font(.system(.footnote, design: .rounded))
                        .foregroundStyle(Theme.ink2)
                }
                Button {
                    busy = true
                    Task {
                        await account.tryAgain()
                        busy = false
                    }
                } label: {
                    if busy {
                        ProgressView().tint(Theme.ink).frame(maxWidth: .infinity)
                    } else {
                        Text("Try again").frame(maxWidth: .infinity)
                    }
                }
                .buttonStyle(BigButtonStyle(color: Theme.sunshine))
                .disabled(busy)
                .padding(.top, 6)

                Button {
                    account.signOut()
                } label: {
                    Text("Sign out").frame(maxWidth: .infinity)
                }
                .buttonStyle(BigButtonStyle(color: Theme.line))

                Button("Settings") { showSettings = true }
                    .font(.fun(.subheadline, .heavy))
                    .foregroundStyle(Theme.ink2)
                    .frame(minHeight: 44)
            }
            .padding(28)
            .frame(maxWidth: 460)
            .cardBackground()
            .padding(18)
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet().environment(store).environment(account)
        }
    }
}
