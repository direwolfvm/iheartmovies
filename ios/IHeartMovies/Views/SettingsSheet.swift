import SwiftUI

/// Where the app finds the family's list.
struct SettingsSheet: View {
    @Environment(LibraryStore.self) private var store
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
                        Text("This is the computer running the I ♥ Movies web app. A grown-up sets this up.")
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
            _ = try await API.health(server: address.isEmpty ? API.defaultServer : address)
            serverURL = address.isEmpty ? API.defaultServer : address
            ok = true
            result = "Connected!"
            await store.refresh()
        } catch {
            ok = false
            result = (error as? APIError)?.message ?? "Couldn't connect."
        }
    }
}
