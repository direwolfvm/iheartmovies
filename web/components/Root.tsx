"use client";

import { useCallback, useEffect, useState } from "react";
import { needsSignIn, signOut, start } from "@/lib/session";
import { App } from "./App";
import { Brand } from "./Brand";
import { SignIn } from "./SignIn";

type Stage =
  | { name: "starting" }
  | { name: "unreachable" }
  | { name: "signedOut"; notice: string }
  | { name: "ready"; email: string | null };

/** Decides between the sign-in screen and the list. Locally there is no sign-in at all. */
export function Root() {
  const [stage, setStage] = useState<Stage>({ name: "starting" });

  const begin = useCallback(async () => {
    try {
      const { email } = await start();
      if (needsSignIn() && !email) setStage({ name: "signedOut", notice: "" });
      else setStage({ name: "ready", email });
    } catch {
      setStage({ name: "unreachable" });
    }
  }, []);

  useEffect(() => {
    // State is only set once the settings have arrived from the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void begin();
  }, [begin]);

  const leave = useCallback((notice = "") => {
    signOut();
    setStage({ name: "signedOut", notice });
  }, []);

  if (stage.name === "ready") {
    return <App email={stage.email} onSignOut={() => leave()} onSessionEnded={() => leave("Please sign in again.")} />;
  }

  return (
    <div className="page page-narrow">
      <header className="top">
        <div className="brand-row">
          <Brand />
        </div>
      </header>
      <main>
        {stage.name === "starting" && <p className="quiet-note center">Getting ready…</p>}
        {stage.name === "unreachable" && (
          <div className="empty">
            <p>We could not reach the list.</p>
            <button type="button" className="pill-button" onClick={() => void begin()}>
              Try again
            </button>
          </div>
        )}
        {stage.name === "signedOut" && (
          <SignIn notice={stage.notice} onSignedIn={(email) => setStage({ name: "ready", email })} />
        )}
      </main>
    </div>
  );
}
