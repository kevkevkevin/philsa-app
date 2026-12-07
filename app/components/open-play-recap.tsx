"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { Award, Download, Share2, Sparkles } from "lucide-react";
import type { OpenPlayRecap } from "@/lib/open-play-recap";
import { jeddahTime } from "@/lib/play";
import { recapCardSize, renderRecapCard } from "@/lib/recap-card";

const fileName = "philsa-open-play-recap.png";
const tally = (count: number, singular: string, plural = `${singular}s`) => `${count} ${count === 1 ? singular : plural}`;

function RecapCard({ recap }: { recap: OpenPlayRecap }) {
  const [asset, setAsset] = useState<{ url: string; file: File } | null>();
  const [message, setMessage] = useState("");
  const download = useRef<HTMLAnchorElement>(null);
  const xp = recap.matchXp + recap.challengeXp;
  const summary = [recap.playerName, tally(recap.games.length, "game"), tally(recap.wins, "win"),
    tally(recap.games.length - recap.wins, "loss", "losses"), `${xp} XP earned`].join(" · ");

  useEffect(() => {
    let active = true;
    let url: string | undefined;
    void renderRecapCard(recap).then((blob) => {
      if (!active) return;
      const file = new File([blob], fileName, { type: "image/png" });
      url = URL.createObjectURL(file);
      setAsset({ url, file });
    }).catch(() => { if (active) setAsset(null); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [recap]);

  async function share() {
    if (!asset) return;
    const files = [asset.file];
    setMessage("");
    try {
      if (navigator.canShare?.({ files })) await navigator.share({ files });
      else {
        download.current?.click();
        setMessage("Card downloaded. Attach it in your club chat or send it to a friend.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Sharing is unavailable. Use Download PNG to save your card.");
    }
  }

  return <div className="recap-card">
    {asset ? <Image className="recap-image" src={asset.url} alt={summary} {...recapCardSize} unoptimized /> : <p className="recap-summary">{summary}</p>}
    {asset ? <div className="button-row recap-share">
      <button type="button" className="button button-primary" onClick={() => void share()}><Share2 size={17} /> Share recap</button>
      <a className="button button-secondary" ref={download} href={asset.url} download={fileName}><Download size={17} /> Download PNG</a>
    </div> : asset === null ? <p className="profile-empty" role="status">The share card couldn’t be created on this device.</p> : null}
    {message && <p className="profile-empty" role="status">{message}</p>}
  </div>;
}

export function SessionRecap({ sessionId }: { sessionId: string }) {
  const [recap, setRecap] = useState<OpenPlayRecap>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const id = useId();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/sessions/recap?id=${encodeURIComponent(sessionId)}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json() as { recap?: OpenPlayRecap; error?: string };
        if (!response.ok || !data.recap) throw new Error(data.error || "Your recap couldn’t be loaded.");
        if (!controller.signal.aborted) setRecap(data.recap);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Your recap couldn’t be loaded.");
      }
    }
    void load();
    return () => controller.abort();
  }, [sessionId, attempt]);

  return <section className="form-panel session-recap" aria-labelledby={id}>
    <h3 id={id}><Sparkles size={21} /> Your Open Play recap</h3>
    {error ? <div className="load-error" role="alert"><span>{error}</span><button type="button" className="text-link" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button></div>
      : !recap ? <p className="profile-empty" role="status">Loading your recap…</p> : <>
        <RecapCard recap={recap} />
        {recap.challengeXp > 0 && <p className="recap-xp-note">{recap.matchXp} match XP + {recap.challengeXp} weekly challenge XP</p>}
        {recap.badge ? <div className="recap-badge">
          <span className="mini-icon"><Award size={22} aria-hidden="true" /></span>
          <div><small>Next badge</small><strong>{recap.badge.title}</strong><p>{recap.badge.description}</p>
            <div className="achievement-progress"><progress aria-label={`${recap.badge.title} progress`} value={recap.badge.current} max={recap.badge.target} />
              <span>{recap.badge.current}/{recap.badge.target}</span></div></div>
        </div> : recap.hasProfile && <p className="recap-xp-note">All achievement badges unlocked.</p>}
        <h4>Your games</h4>
        {recap.games.length ? <ol className="recap-game-list">{recap.games.map((game) => {
          const won = game.score[0] > game.score[1];
          return <li key={game.id}>
            <div><strong>{game.court}</strong><small>{jeddahTime(game.completedAt)}</small>
              <p>{game.partnerName && <>With {game.partnerName} · </>}vs {game.opponentNames.join(" & ")}</p></div>
            <div className="recap-game-score"><span className={won ? "recap-won" : "recap-lost"}>{won ? "Win" : "Loss"}</span>
              <strong aria-label={`Your team ${game.score[0]}, opponents ${game.score[1]}`}>{game.score.join("–")}</strong></div>
          </li>;
        })}</ol> : <p className="profile-empty">You have no completed games in this session.</p>}
      </>}
  </section>;
}
