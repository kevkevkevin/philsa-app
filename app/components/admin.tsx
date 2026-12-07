"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, MapPin, Pencil, Plus, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import type { AdminClub, AdminCourt, AdminPlayer } from "@/lib/moderation";
import { Dialog } from "./ui";
import { TournamentAdmin } from "./tournament-admin";

const sections = [["players", "Players"], ["clubs", "Clubs"], ["courts", "Courts"], ["tournaments", "Tournaments"]] as const;
type Section = (typeof sections)[number][0];
type CatalogSection = Exclude<Section, "tournaments">;
type AdminResponse = { players?: AdminPlayer[]; clubs?: AdminClub[]; courts?: AdminCourt[]; more?: boolean };
type Operation = { action: string; id?: string; status?: string; court?: object; archived?: boolean };
type Confirmation = { title: string; description: string; confirm: string; data: Operation; feedback?: string };
const pageSize = 24;

function playerDeleteName(player: AdminPlayer) {
  if (!player.displayName) return player.email ?? player.id;
  const account = player.username ? `@${player.username}` : player.email ?? player.id;
  return `${player.displayName} (${account})`;
}

async function adminRequest(path: string, body?: Operation, signal?: AbortSignal) {
  const response = await fetch(`/api/admin${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store", signal });
  const data = await response.json().catch(() => null) as (AdminResponse & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || "Administration is temporarily unavailable.");
  return data;
}

function CourtFields({ court, pending, submit }: { court: AdminCourt | null; pending: boolean; submit: (fields: object) => void }) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return <form className="dialog-stack" onSubmit={save}>
    <label>Venue name<input name="name" defaultValue={court?.name} required maxLength={100} /></label>
    <div className="field-pair">
      <label>City<input name="city" defaultValue={court?.city ?? "Jeddah"} required maxLength={60} /></label>
      <label>Neighborhood<input name="neighborhood" defaultValue={court?.neighborhood} maxLength={80} /></label>
    </div>
    <label>Street address<input name="address" defaultValue={court?.address} required maxLength={200} /></label>
    <div className="field-pair">
      <label>Venue type<input name="type" placeholder="e.g. Indoor" defaultValue={court?.type} required maxLength={60} /></label>
      <label>Booking phone<input name="phone" type="tel" defaultValue={court?.phone} maxLength={32} /></label>
    </div>
    <label>Google Maps or directions link<input name="mapUrl" type="url" placeholder="https://…" defaultValue={court?.mapUrl} maxLength={1000} /></label>
    <label>GPS coordinates <small>Optional</small><input name="coordinates" placeholder="21.5485625, 39.1329375" defaultValue={court?.coordinates} maxLength={80} /></label>
    <label>WhatsApp link<input name="whatsapp" type="url" placeholder="https://wa.me/966…" defaultValue={court?.whatsapp} maxLength={1000} /></label>
    <div className="field-pair">
      <label>Website or booking link<input name="link" type="url" placeholder="https://…" defaultValue={court?.link} maxLength={1000} /></label>
      <label>Link label<input name="sourceLabel" placeholder="Venue website" defaultValue={court?.sourceLabel} maxLength={40} /></label>
    </div>
    <label>About the venue<textarea name="description" rows={3} defaultValue={court?.description} maxLength={600} /></label>
    <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Save court"}</button>
  </form>;
}

function AdminPanel({ catalogChanged }: { catalogChanged: (catalog: CatalogSection) => void }) {
  const [section, setSection] = useState<Section>("players");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<AdminResponse>();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<Confirmation>();
  const [edit, setEdit] = useState<AdminCourt | null>();

  const load = useCallback(async (signal?: AbortSignal) => {
    if (section === "tournaments") return;
    setError("");
    try {
      const params = new URLSearchParams({ section, q: search, offset: String(offset) });
      const result = await adminRequest(`?${params}`, undefined, signal);
      if (!signal?.aborted) setData(result);
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t load this section.");
    }
  }, [offset, search, section]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function mutate(operation: Operation, status: string) {
    if (section === "tournaments") return;
    setPending(true);
    setError("");
    setFeedback("");
    try {
      await adminRequest("", operation);
      setFeedback(status);
      setConfirm(undefined);
      setEdit(undefined);
      if (section !== "players" || operation.action === "delete-player") catalogChanged(section);
      if (operation.action.startsWith("delete-") && offset && !data?.more && data?.[section]?.length === 1) goToPage(offset - pageSize);
      else await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t save that change."); }
    finally { setPending(false); }
  }

  function goToPage(position: number) { setData(undefined); setOffset(position); }
  function searchFor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    if (query === search && offset === 0) return;
    setData(undefined);
    setOffset(0);
    setSearch(query);
  }

  const tabs = <div className="tabs" role="group" aria-label="Admin sections">
      {sections.map(([id, name]) => <button key={id} className="tab" type="button" aria-pressed={section === id} disabled={pending}
        onClick={() => { if (section !== id) { setData(undefined); setSearch(""); setOffset(0); setSection(id); setFeedback(""); } }}>{name}</button>)}
    </div>;
  if (section === "tournaments") return <>{tabs}<TournamentAdmin /></>;
  return <>{tabs}
    <div className="admin-toolbar">
      {section === "courts" ? <button type="button" className="button button-primary" onClick={() => setEdit(null)}><Plus size={17} /> Add court</button>
        : <form key={section} className="admin-search" onSubmit={searchFor}>
          <label>Search {section}<input name="q" type="search" maxLength={254} defaultValue={search} /></label>
          <button className="button button-secondary" disabled={pending}>Search</button>
        </form>}
    </div>
    {feedback && <p className="admin-feedback" role="status"><Check size={17} /> {feedback}</p>}
    {error && !confirm && edit === undefined && <div className="load-error" role="alert"><span>{error}</span><button className="text-link" type="button" onClick={() => void load()}>Refresh</button></div>}
    {!data && !error && <p role="status">Loading {section}…</p>}
    <ul className="admin-list">
      {data?.players?.map((player) => <li key={player.id} className="form-panel">
        <div><h2>{player.displayName ?? player.email ?? "Player without a profile"}</h2>
          <p>{[player.username && `@${player.username}`, player.displayName && player.email].filter(Boolean).join(" · ") || player.id}</p>
          <span className={`admin-badge admin-${player.status}`}>{player.status}</span></div>
        {player.self ? <span className="admin-badge">Your account</span> : <div className="button-row">
          {player.status === "banned" && <button type="button" className="button button-soft" disabled={pending} onClick={() =>
            void mutate({ action: "moderate-player", id: player.id, status: "approved" }, "Player restored.")}>Restore player</button>}
          {player.status !== "banned" && <button type="button" className="button button-danger" disabled={pending} onClick={() =>
            setConfirm({ title: "Ban player", description: `${player.displayName ?? player.email ?? "This player"} will lose access to hosting, joining, and scoring. You can restore access here.`, confirm: "Ban player", data: { action: "moderate-player", id: player.id, status: "banned" } })}>Ban</button>}
          <button type="button" className="button button-danger" disabled={pending} aria-label={`Delete player ${playerDeleteName(player)}`} onClick={() =>
            setConfirm({ title: "Delete player", description: `Delete ${playerDeleteName(player)} from PHILSA? This permanently removes their profile, ends their hosted sessions, and signs them out. Shared match results and club listings are kept.`,
              confirm: "Delete player", data: { action: "delete-player", id: player.id }, feedback: "Player deleted." })}><Trash2 size={16} /> Delete</button>
        </div>}
      </li>)}
      {data?.clubs?.map((club) => <li key={club.id} className="form-panel">
        <div><h2>{club.name}</h2><p>{club.city}{club.owner && ` · ${club.owner}`}</p>{club.description && <p>{club.description}</p>}
          {club.website && <a className="text-link" href={club.website} target="_blank" rel="noopener noreferrer">Review club link</a>}
          <span className={`admin-badge admin-${club.status}`}>{club.status}</span></div>
        <div className="button-row">
          {club.status !== "approved" && <button type="button" className="button button-soft" disabled={pending} onClick={() =>
            void mutate({ action: "moderate-club", id: club.id, status: "approved" }, "Club approved and listed.")}>Approve</button>}
          {club.status !== "rejected" && <button type="button" className="button button-danger" disabled={pending} onClick={() =>
            setConfirm({ title: "Reject club", description: `${club.name} will be hidden from the public club directory.`, confirm: "Reject club", data: { action: "moderate-club", id: club.id, status: "rejected" } })}>Reject</button>}
          <button type="button" className="button button-danger" disabled={pending} aria-label={`Delete club ${club.name} in ${club.city}`} onClick={() =>
            setConfirm({ title: "Delete club", description: `Permanently delete ${club.name} in ${club.city}? Its membership links and pending join requests will be cleared. Members keep their PHILSA profiles.`,
              confirm: "Delete club", data: { action: "delete-club", id: club.id }, feedback: "Club deleted." })}><Trash2 size={16} /> Delete</button>
        </div>
      </li>)}
      {data?.courts?.map((court) => <li key={court.id} className="form-panel">
        <div><h2><MapPin size={16} /> {court.name}</h2><p>{court.address} · {court.city ?? "Jeddah"}</p>{court.phone && <p>{court.phone}</p>}
          {court.archived && <span className="admin-badge">Removed</span>}</div>
        <div className="button-row">
          <button type="button" className="button button-soft" disabled={pending} onClick={() => setEdit(court)}><Pencil size={15} /> Edit</button>
          {court.archived ? <button type="button" className="button button-secondary" disabled={pending} onClick={() =>
            void mutate({ action: "set-court-archived", id: court.id, archived: false }, "Court restored to the directory.")}>Restore</button>
            : <button type="button" className="button button-danger" disabled={pending} onClick={() =>
              setConfirm({ title: "Remove court", description: `${court.name} will be removed from the public directory. Its existing Open Play sessions will still have their saved venue.`, confirm: "Remove court", data: { action: "set-court-archived", id: court.id, archived: true } })}>Remove</button>}
        </div>
      </li>)}
    </ul>
    {data && !(data[section]?.length) && <p className="profile-empty">No {section} found.</p>}
    {(offset > 0 || data?.more) && <div className="button-row">
      <button type="button" className="button button-secondary" disabled={!offset || pending} onClick={() => goToPage(offset - pageSize)}>Previous</button>
      <button type="button" className="button button-secondary" disabled={!data?.more || pending} onClick={() => goToPage(offset + pageSize)}>Next</button>
    </div>}
    {confirm && <Dialog title={confirm.title} description={confirm.description} onClose={() => { if (!pending) { setConfirm(undefined); setError(""); } }}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="button-row">
        <button type="button" className="button button-secondary" disabled={pending} onClick={() => { setConfirm(undefined); setError(""); }}>Cancel</button>
        <button type="button" className="button button-danger" disabled={pending} onClick={() => void mutate(confirm.data, confirm.feedback ?? "Change saved.")}>{pending ? "Saving…" : confirm.confirm}</button>
      </div>
    </Dialog>}
    {edit !== undefined && <Dialog title={edit ? "Edit court" : "Add court"} onClose={() => { if (!pending) { setEdit(undefined); setError(""); } }}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <CourtFields court={edit} pending={pending} submit={(court) => void mutate({ action: "save-court", id: edit?.id, court }, "Court saved.")} />
    </Dialog>}
  </>;
}

export function AdminDashboard({ allowed, loading, profile, catalogChanged }: { allowed: boolean; loading: boolean; profile: () => void; catalogChanged: (catalog: CatalogSection) => void }) {
  return <section className="screen admin-screen">
    <header className="screen-heading"><div><p className="section-kicker"><ShieldCheck size={17} /> PHILSA</p><h1>Administration</h1></div></header>
    {loading ? <p role="status">Checking admin access…</p> : allowed ? <AdminPanel catalogChanged={catalogChanged} /> :
      <div className="empty"><UsersRound size={26} /><h2>Administrator sign-in required</h2><p>Sign in again with the Supabase account authorized for PHILSA administration.</p>
        <button type="button" className="button button-primary" onClick={profile}>Go to My Profile</button></div>}
  </section>;
}
