"use client";

import { useState, type FormEvent } from "react";
import { Bell, Flame, Trophy } from "lucide-react";
import { battleInviteHours, battleStakes, type BattleInvite, type BattleOffer, type BattlePlayer, type BattleResponse } from "@/lib/points-battles";
import { skillLevels } from "@/lib/players";
import { PlayerPortrait } from "./player-art";

export function BattleRibbon() { return <span className="battle-ribbon"><Flame size={17} aria-hidden="true" /> POINTS BATTLE</span>; }

export function BattlePlayerProfile({ person, viewerId, roster, sessionId, balance, canInvite, offer }: {
  person: BattlePlayer; viewerId?: string; roster: BattlePlayer[]; sessionId: string; balance?: number; canInvite: boolean;
  offer: (input: BattleOffer) => Promise<void>;
}) {
  const [inviting, setInviting] = useState(false);
  const [teammate, setTeammate] = useState("");
  const [otherOpponent, setOtherOpponent] = useState("");
  const [stake, setStake] = useState<number>(10);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const choices = roster.filter((player) => player.id !== viewerId && player.id !== person.id);
  const eligible = canInvite && !!viewerId && person.id !== viewerId;
  const level = skillLevels.find(({ value }) => value === person.skill);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible || !viewerId || !teammate || !otherOpponent) return;
    setPending(true);
    setError("");
    try { await offer({ action: "offer", sessionId, lineup: [viewerId, teammate, person.id, otherOpponent], stake }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The invitation couldn’t be sent."); }
    finally { setPending(false); }
  }

  return <div className="dialog-stack">
    <div className="battle-profile"><PlayerPortrait avatar={person.avatar} photoUrl={person.photoUrl} name={person.name} size={58} />
      <div>{person.username && <strong>@{person.username}</strong>}{level && <p>{level.value}.0 {level.name}</p>}</div></div>
    {eligible && (choices.length < 2 ? <p>Four registered players are needed for a Points Battle.</p> : inviting ?
      <form className="dialog-stack battle-offer" onSubmit={send}>
        <h3>Invite to Points Battle</h3>
        <div className="field-pair">
          <label>Your teammate<select value={teammate} onChange={(e) => setTeammate(e.target.value)} required>
            <option value="">Choose player</option>{choices.filter((p) => p.id !== otherOpponent).map((p) => <option key={p.id} value={p.id}>{p.name}{p.username && ` · @${p.username}`}</option>)}
          </select></label>
          <label>{person.name}’s teammate<select value={otherOpponent} onChange={(e) => setOtherOpponent(e.target.value)} required>
            <option value="">Choose player</option>{choices.filter((p) => p.id !== teammate).map((p) => <option key={p.id} value={p.id}>{p.name}{p.username && ` · @${p.username}`}</option>)}
          </select></label>
        </div>
        <label>Battle Points per player<select value={stake} onChange={(e) => setStake(Number(e.target.value))}>
          {battleStakes.map((value) => <option key={value} value={value}>{value} points</option>)}
        </select></label>
        <p className="battle-pot"><Trophy size={17} /> {stake * 4} in the pot · {stake * 2} to each winner</p>
        <p>All four players must accept within {battleInviteHours} hours. {balance !== undefined && `You have ${balance} Battle Points available.`}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={pending || (balance !== undefined && balance < stake)}>{pending ? "Sending…" : "Send invitations"}</button>
      </form> : <button className="button button-primary" type="button" onClick={() => setInviting(true)}><Flame size={17} /> Invite to Points Battle</button>)}
  </div>;
}

function inviteLabel(invite: BattleInvite, accepted: number) {
  if (invite.status === "offered") return accepted === 4 ? "Ready for the host" : `${accepted} of 4 accepted`;
  if (invite.status === "settled") return `Team ${invite.winner === 1 ? "B" : "A"} won`;
  if (invite.status === "live") return "On court";
  if (invite.status === "declined") return "Declined · points returned";
  return invite.status === "expired" ? "Expired · points released" : "Cancelled · points returned";
}

export function BattleInvitations({ invitations, balance, loaded, failed, refresh, respond, open, openCourt }: {
  invitations: BattleInvite[]; balance?: number; loaded: boolean; failed: boolean; refresh: () => void;
  respond: (input: BattleResponse) => Promise<void>; open: (sessionId: string) => void;
  openCourt: (invite: BattleInvite) => void;
}) {
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState("");
  async function change(id: string, action: BattleResponse["action"]) {
    setPending(id);
    setError("");
    try { await respond({ id, action }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The invitation couldn’t be updated."); }
    finally { setPending(undefined); }
  }

  return <div className="dialog-stack">
    {balance !== undefined && <p className="battle-pot"><Flame size={18} /> {balance} Battle Points available</p>}
    {failed && <div className="load-error" role="alert"><span>Invitations couldn’t be loaded.</span><button type="button" className="text-link" onClick={refresh}>Try again</button></div>}
    {!loaded && !failed && <p role="status">Loading invitations…</p>}
    {loaded && !invitations.length && <div className="empty"><Bell size={24} /><p>No Points Battle invitations yet.</p></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <ul className="battle-inbox">
      {invitations.map((invite) => {
        const accepted = invite.players.filter((person) => person.accepted).length;
        const yours = invite.players.find((person) => person.isYou);
        const creator = invite.players.find((person) => person.id === invite.creatorId);
        const openInvite = invite.status === "offered";
        return <li className="form-panel dialog-stack" key={invite.id}>
          <div className="battle-invite-heading"><strong>{invite.title}</strong><span>{inviteLabel(invite, accepted)}</span></div>
          {creator && <p>{creator.isYou ? "You sent this invitation." : `${creator.name} invited you.`}</p>}
          <div className="battle-teams">{[0, 1].map((team) => <div key={team}><strong>Team {team === 0 ? "A" : "B"}</strong>
            {invite.players.filter((person) => person.team === team).map((person) => <span key={person.id}>
              <PlayerPortrait avatar={person.avatar} photoUrl={person.photoUrl} name={person.name} size={23} />{person.isYou ? "You" : person.name}{openInvite && person.accepted && <small>Accepted</small>}</span>)}</div>)}</div>
          <p>{invite.stake} each · {invite.stake * 4} in the pot · {invite.stake * 2} per winner</p>
          {openInvite && <div className="button-row">
            {!yours?.accepted ? <>
              <button className="button button-primary" type="button" disabled={!!pending || (balance !== undefined && balance < invite.stake)} onClick={() => void change(invite.id, "accept")}>Accept battle</button>
              <button className="button button-secondary" type="button" disabled={!!pending} onClick={() => void change(invite.id, "decline")}>Decline</button>
            </> : <button className="button button-secondary" type="button" disabled={!!pending} onClick={() => void change(invite.id, "cancel")}>Withdraw</button>}
          </div>}
          {invite.court ? <button className="button button-battle" type="button" onClick={() => openCourt(invite)}><Flame size={17} /> Go to {invite.court.name}</button>
            : (openInvite || invite.status === "live") && <button className="text-link" type="button" onClick={() => open(invite.sessionId)}>View Open Play</button>}
        </li>;
      })}
    </ul>
  </div>;
}
