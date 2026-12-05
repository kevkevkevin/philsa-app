"use client";

import { useId, useState } from "react";
import { Flag } from "lucide-react";

export function EndSessionButton({ end, disabled = false }: { end: () => Promise<void>; disabled?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const promptId = useId();

  async function finish() {
    setPending(true);
    setError("");
    try {
      await end();
      setConfirming(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The session couldn’t be ended. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <div className="end-session">
    <button type="button" className="button button-secondary" aria-expanded={confirming}
      aria-controls={confirming ? promptId : undefined} disabled={disabled || pending}
      onClick={() => { setConfirming(!confirming); setError(""); }}><Flag size={17} /> End session</button>
    {confirming && <div id={promptId} className="end-session-prompt">
      <p>Close sign-ups and scoring? Completed games and leaderboard points are kept. Matches still in play will end without a winner.</p>
      <div className="button-row">
        <button className="button button-primary" type="button" disabled={disabled || pending} onClick={() => void finish()}>{pending ? "Ending…" : "Confirm end session"}</button>
        <button className="button button-secondary" type="button" disabled={pending} onClick={() => { setConfirming(false); setError(""); }}>Keep session open</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>}
  </div>;
}
