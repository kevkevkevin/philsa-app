"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ListChecks } from "lucide-react";
import { changeClubMembership, loadClubRequests } from "@/hooks/use-player-data";
import type { Club, ClubJoinPolicy, ClubJoinRequest } from "@/lib/players";
import { PlayerPortrait } from "./player-art";

const pageSize = 24;

export function JoinPolicyOptions() {
  return <><option value="open">Join immediately</option><option value="approval">Chairman or creator approval</option></>;
}

export function ClubMembership({ club, changed }: { club: Club; changed: () => void }) {
  const [policy, setPolicy] = useState(club.joinPolicy);
  const [selected, setSelected] = useState<ClubJoinPolicy>();
  const [requests, setRequests] = useState<ClubJoinRequest[]>();
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const joinPolicy = selected ?? policy;

  const load = useCallback(async (page: number, signal?: AbortSignal) => {
    try {
      const data = await loadClubRequests(club.id, page, signal);
      if (signal?.aborted) return;
      if (page && !data.requests.length) { setOffset(Math.max(0, page - pageSize)); return; }
      setPolicy(data.policy);
      setRequests(data.requests);
      setNextOffset(data.nextOffset);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Club requests couldn’t be loaded.");
    }
  }, [club.id]);

  useEffect(() => {
    const controller = new AbortController();
    void load(offset, controller.signal);
    return () => controller.abort();
  }, [load, offset, club.membershipRequests, club.joinPolicy]);

  async function savePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    setError("");
    try {
      await changeClubMembership(club.id, { action: "policy", policy: joinPolicy });
      setSelected(undefined);
      setPolicy(joinPolicy);
      setNotice("Join policy saved.");
      changed();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The join policy couldn’t be saved."); }
    finally { setSaving(false); }
  }

  async function review(request: ClubJoinRequest, decision: "approve" | "decline") {
    setSaving(true);
    setNotice("");
    setError("");
    try {
      await changeClubMembership(club.id, { action: "review", playerId: request.id, requestedAt: request.requestedAt, decision });
      setNotice(decision === "approve" ? `${request.display_name} joined the club.` : `Request from ${request.display_name} declined.`);
      changed();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The request couldn’t be updated."); }
    finally { await load(offset); setSaving(false); }
  }

  return <section className="club-people-panel club-membership-panel" aria-labelledby="membership-heading">
    <h3 id="membership-heading"><ListChecks size={18} /> Club membership</h3>
    <form className="club-policy-form" onSubmit={savePolicy}>
      <label>How players join<select value={joinPolicy} onChange={(event) => setSelected(event.target.value as ClubJoinPolicy)} disabled={saving}>
        <JoinPolicyOptions />
      </select></label>
      <button className="button button-soft" disabled={saving || joinPolicy === policy}>Save policy</button>
    </form>
    <h4>Join requests</h4>
    {policy === "open" && !!requests?.length && <p>Open membership applies to new joins. Review earlier requests below.</p>}
    {!requests && !error && <p role="status">Loading join requests…</p>}
    {requests && !requests.length && <p>No pending requests.</p>}
    {!!requests?.length && <ul className="club-people-list">
      {requests.map((person) => <li key={person.id}>
        <div className="club-person"><PlayerPortrait avatar={person.avatar} photoUrl={person.photoUrl} name={person.display_name} size={36} />
          <div><strong>{person.display_name}</strong><small>@{person.username}</small></div></div>
        <div className="button-row">
          <button type="button" className="button button-soft" disabled={saving || club.status !== "approved"} onClick={() => void review(person, "approve")}>
            Approve<span className="sr-only"> {person.display_name}</span></button>
          <button type="button" className="button button-secondary" disabled={saving || club.status !== "approved"} onClick={() => void review(person, "decline")}>
            Decline<span className="sr-only"> {person.display_name}</span></button>
        </div>
      </li>)}
    </ul>}
    {(offset > 0 || nextOffset !== null) && <div className="button-row">
      <button type="button" className="button button-secondary" disabled={!offset || saving} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</button>
      <button type="button" className="button button-secondary" disabled={nextOffset === null || saving} onClick={() => { if (nextOffset !== null) setOffset(nextOffset); }}>Next</button>
    </div>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
