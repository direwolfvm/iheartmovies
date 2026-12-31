import SwiftUI

/// Sign-in for the hosted list. A grown-up does this once per device.
struct AuthView: View {
    @Environment(Account.self) private var account
    @Environment(LibraryStore.self) private var store

    @State private var email = ""
    @State private var password = ""
    @State private var creating = false
    @State private var busy = false
    @State private var message: String?
    @State private var showSettings = false
    @FocusState private var focus: Field?

    private enum Field { case email, password }

    private var canSubmit: Bool {
        !busy && !email.trimmingCharacters(in: .whitespaces).isEmpty && password.count >= 8
    }

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            ScrollView {
                VStack(spacing: 18) {
                    VStack(spacing: 6) {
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

                        Text(creating ? "Create a grown-up account" : "A grown-up signs in here")
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.ink2)
                    }
                    .padding(.top, 36)

                    VStack(alignment: .leading, spacing: 14) {
                        field("Email") {
                            TextField("Email", text: $email, prompt: Text(verbatim: "you@example.com"))
                                .textContentType(.username)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(.next)
                                .focused($focus, equals: .email)
                                .onSubmit { focus = .password }
                        }
                        field("Password") {
                            SecureField("Password", text: $password, prompt: Text(verbatim: "At least 8 characters"))
                                .textContentType(creating ? .newPassword : .password)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(.go)
                                .focused($focus, equals: .password)
                                .onSubmit { if canSubmit { submit() } }
                        }

                        if creating {
                            Text("Only family members get in. We'll email you a link to confirm your address.")
                                .font(.system(.footnote, design: .rounded))
                                .foregroundStyle(Theme.ink2)
                        }

                        if let message {
                            Text(message)
                                .font(.fun(.subheadline, .heavy))
                                .foregroundStyle(Theme.ink)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(12)
                                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Theme.sunshine.opacity(0.3)))
                        }

                        Button {
                            submit()
                        } label: {
                            if busy {
                                ProgressView().tint(Theme.ink).frame(maxWidth: .infinity)
                            } else {
                                Text(creating ? "Create account" : "Sign in").frame(maxWidth: .infinity)
                            }
                        }
                        .buttonStyle(BigButtonStyle(color: Theme.sunshine))
                        .disabled(!canSubmit)
                        .opacity(canSubmit || busy ? 1 : 0.55)

                        VStack(spacing: 2) {
                            Button(creating ? "I already have an account" : "Create an account") {
                                creating.toggle()
                                message = nil
                            }
                            if !creating {
                                Button("Forgot password?") { reset() }
                            }
                        }
                        .font(.fun(.subheadline, .heavy))
                        .foregroundStyle(Theme.ink2)
                        .buttonStyle(LinkRowStyle())
                        .frame(maxWidth: .infinity)
                    }
                    .padding(20)
                    .cardBackground()

                    Button {
                        showSettings = true
                    } label: {
                        Label("Settings", systemImage: "gearshape.fill")
                            .font(.fun(.subheadline, .heavy))
                            .foregroundStyle(Theme.ink2)
                            .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 24)
                .frame(maxWidth: 460)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet().environment(store).environment(account)
        }
        .onAppear {
            message = account.notice
            account.notice = nil
        }
    }

    private func field(_ label: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.fun(.subheadline, .heavy))
                .foregroundStyle(Theme.ink)
            content()
                .font(.system(.body, design: .rounded))
                .foregroundStyle(Theme.ink)
                .padding(.horizontal, 14)
                .frame(minHeight: 52)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Theme.background))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Theme.outline, lineWidth: 2))
        }
    }

    private func submit() {
        busy = true
        message = nil
        focus = nil
        let address = email.trimmingCharacters(in: .whitespaces)
        Task {
            defer { busy = false }
            do {
                if creating {
                    try await account.signUp(email: address, password: password)
                    creating = false
                    password = ""
                    message = "Check your email for a confirmation link, then sign in here."
                } else {
                    try await account.signIn(email: address, password: password)
                }
            } catch {
                message = error.localizedDescription
            }
        }
    }

    private func reset() {
        let address = email.trimmingCharacters(in: .whitespaces)
        guard !address.isEmpty else {
            message = "Type your email first, then choose Forgot password."
            return
        }
        Task {
            await account.sendPasswordReset(email: address)
            message = "If that email has an account, a reset link is on its way."
        }
    }
}

/// A plain text button with a full-height tap target.
private struct LinkRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(minHeight: 44)
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

#Preview("Sign in") {
    AuthView().environment(Account.shared).environment(LibraryStore())
}
