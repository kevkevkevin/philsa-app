"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, UsersRound } from "lucide-react";
import { loadClubRoster, setClubChairman } from "@/hooks/use-player-data";
import type { Club, ClubMember, ClubRoster } from "@/lib/players";
import { PlayerPortrait } from "./player-art";

function ClubPerson({ person }: { person: ClubMember }) {
  return <div className="club-person">
    <PlayerPortrait avatar={person.avatar} photoUrl={person.photoUrl} name={person.display_name} size={38} />
    <div><strong>{person.display_name}</strong><small>@{person.username}</small></div>
  </div>;
}

export function ClubPeople({ club, revision, changed }: { club: Club; revision: number; changed: () => void }) {
  const [roster, setRoster] = useState<ClubRoster>();
  const [loading, setLoading] = useState(true);
  const [failedOffset, setFailedOffset] = useState<number>();
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const nextOffset = roster?.nextOffset;
  const editing = club.owned && changing;

  const load = useCallback(async (offset: number, signal?: AbortSignal) => {
    setLoading(true);
    setFailedOffset(undefined);
    try {
      const next = await loadClubRoster(club.id, offset, signal);
      if (signal?.aborted) return;
      setRoster((previous) => {
        if (!offset || !previous) return next;
        const loaded = new Set(previous.members.map(({ id }) => id));
        return { ...next, members: [...previous.members, ...next.members.filter(({ id }) => !loaded.has(id))] };
      });
    } catch { if (!signal?.aborted) setFailedOffset(offset); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [club.id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(0, controller.signal);
    return () => controller.abort();
  }, [load, revision]);

  async function appoint(id: string | null) {
    setSaving(true);
    setFeedback(undefined);
    try {
      await setClubChairman(club.id, id);
      setChanging(false);
      setFeedback({ text: "Chairman updated." });
      changed();
      await load(0);
    } catch (cause) {
      setFeedback({ text: cause instanceof Error ? cause.message : "The chairman couldn’t be updated.", error: true });
    } finally { setSaving(false); }
  }

  return <>
    {roster && <>
      <section className="club-people-panel club-chairman" aria-labelledby="club-chairman-heading">
        <h3 id="club-chairman-heading"><ShieldCheck size={18} /> Chairman</h3>
        {roster.chairman ? <ClubPerson person={roster.chairman} /> : <p>The chairman hasn’t been listed yet.</p>}
        {club.owned && <button className="text-link" type="button" aria-expanded={changing} disabled={saving} onClick={() => setChanging(!changing)}>
          {changing ? "Cancel chairman change" : "Change chairman"}
        </button>}
        {editing && <><p>Choose a member below or set the club owner as chairman.</p>
          <button className="button button-secondary" type="button" disabled={saving} onClick={() => void appoint(null)}>Set club owner</button></>}
        {feedback && <p className={feedback.error ? "form-error" : undefined} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </section>
      <section className="club-people-panel" aria-labelledby="club-members-heading">
        <h3 id="club-members-heading"><UsersRound size={18} /> Members <span>{roster.memberCount}</span></h3>
        {roster.members.length ? <ul className="club-people-list">
          {roster.members.map((person) => <li key={person.id}>
            <ClubPerson person={person} />
            {person.id === roster.chairman?.id ? <span className="club-role">Chairman</span> : editing &&
              <button className="button button-soft" type="button" disabled={saving} onClick={() => void appoint(person.id)}>
                Make chairman<span className="sr-only"> for {person.display_name}</span>
              </button>}
          </li>)}
        </ul> : <p>No members have selected this club yet.</p>}
        {!loading && failedOffset === undefined && nextOffset != null && <button className="button button-secondary" type="button"
          onClick={() => void load(nextOffset)}>Load more members</button>}
      </section>
    </>}
    {loading && <p role="status">Loading members…</p>}
    {failedOffset !== undefined && <div className="load-error" role="alert"><span>The club roster couldn’t be loaded.</span>
      <button className="text-link" type="button" onClick={() => void load(failedOffset)}>Try again</button></div>}
  </>;
}
