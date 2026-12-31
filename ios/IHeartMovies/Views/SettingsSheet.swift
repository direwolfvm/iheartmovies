import SwiftUI

/// Where the app finds the family's list.
struct SettingsSheet: View {
    @Environment(LibraryStore.self) private var store
    @Environment(Account.self) private var account
    @Environment(\.dismiss) private var dismiss
    @AppStorage(API.serverKey) private var serverURL = API.defaultServer

    @State private var draft = ""
    @State private var checking = false
    @State private var result: String?
    @State private var ok = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Server address")
                            .font(.fun(.headline, .heavy))
                            .foregroundStyle(Theme.ink)
                        TextField(API.defaultServer, text: $draft)
                            .font(.system(.body, design: .monospaced))
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .padding(14)
                            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Theme.background))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Theme.line, lineWidth: 2))
                        Text("Where the family's list lives. A grown-up sets this up. Reset goes back to the family's online list.")
                            .font(.system(.footnote, design: .rounded))
                            .foregroundStyle(Theme.ink2)

                        HStack(spacing: 10) {
                            Button {
                                Task { await save() }
                            } label: {
                                if checking {
                                    ProgressView().tint(Theme.ink).frame(maxWidth: .infinity)
                                } else {
                                    Text("Save and check").frame(maxWidth: .infinity)
                                }
                            }
                            .buttonStyle(BigButtonStyle(color: Theme.sunshine))
                            .disabled(checking)

                            Button("Reset") {
                                draft = API.defaultServer
                                result = nil
                            }
                            .buttonStyle(BigButtonStyle(color: Theme.line))
                        }

                        if let result {
                            Label(result, systemImage: ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                                .font(.fun(.subheadline, .heavy))
                                .foregroundStyle(ok ? Theme.mint : Theme.coral)
                        }
                    }
                    .padding(18)
                    .cardBackground()

                    if let email = account.signedInEmail {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Signed in")
                                .font(.fun(.headline, .heavy))
                                .foregroundStyle(Theme.ink)
                            Text(email)
                                .font(.system(.body, design: .rounded))
                                .foregroundStyle(Theme.ink2)
                                .textSelection(.enabled)
                            Button("Sign out") {
                                account.signOut()
                                dismiss()
                            }
                            .buttonStyle(BigButtonStyle(color: Theme.line))
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(18)
                        .cardBackground()
                    }

                    Text("This product uses the TMDB API but is not endorsed or certified by TMDB.")
                        .font(.system(.footnote, design: .rounded))
                        .foregroundStyle(Theme.ink2)
                        .padding(.horizontal, 6)
                }
                .padding(18)
            }
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.font(.fun(.body, .heavy))
                }
            }
        }
        .preferredColorScheme(.light)
        .onAppear { draft = serverURL }
    }

    private func save() async {
        let address = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        checking = true
        defer { checking = false }
        do {
            let target = address.isEmpty ? API.defaultServer : address
            _ = try await API.health(server: target)
            let changed = API.normalized(target) != API.normalized(serverURL)
            serverURL = target
            ok = true
            result = "Connected!"
            if changed {
                // A different server has its own list and its own sign-in rules.
                account.serverChanged()
                store.reset()
            }
            await store.refresh()
        } catch {
            ok = false
            result = (error as? APIError)?.message ?? "Couldn't connect."
        }
    }
}
