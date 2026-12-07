"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Award, Bell, CalendarDays, Check, CircleDot, House, MapPin, Map, Search, Smartphone, Target, UsersRound, UserRound, Play, Phone, List, Trophy,
} from "lucide-react";
import { googleMaps, sampleSessions, sessionCourts, venueMapUrl, venueQuery, type Session, type SessionAction, type SessionInput, type Venue } from "@/lib/play";
import { Dialog, MapPreview, VenueDetails } from "./ui";
import { HostForm, SessionCard, SessionDetails } from "./open-play";
import { HostedMatch, PracticeScorekeeper } from "./match";
import { LiveMatchBoard } from "./live-matches";
import { useLiveMatches } from "@/hooks/use-live-matches";
import type { LiveMatch } from "@/lib/live-matches";
import { ClubDirectory, ClubForm, ClubProfile, Onboarding, PlayerProfile, ProfileEditor } from "./players";
import { HostedPlayDashboard, HostedPlayList } from "./hosted-play";
import { Leaderboard, RankingCard } from "./leaderboard";
import { Pickleball, PlayerPortrait } from "./player-art";
import { usePlayerData } from "@/hooks/use-player-data";
import { AccountForm, type AccountMode } from "./account";
import type { Club, ClubRegistration, PlayerFields } from "@/lib/players";
import type { HostedCourt, HostedPlay as PlaySummary, RosterPlayer } from "@/lib/hosted-play";
import type { DoublesSetup } from "@/lib/side-out";
import { playerStatusMessage } from "@/lib/moderation";
import { AdminDashboard } from "./admin";
import { usePointsBattles } from "@/hooks/use-points-battles";
import { usePersonalProgress } from "@/hooks/use-personal-progress";
import type { BattleInvite, BattlePlayer } from "@/lib/points-battles";
import { BattleInvitations, BattlePlayerProfile } from "./points-battles";
import { ChallengesScreen } from "./challenges";
import { AchievementsScreen } from "./achievements";
import { TournamentBanner, TournamentsScreen, useTournamentFeed } from "./tournaments";

const navigation = [
  { id: "home", name: "Clubhouse", mobile: "Home", icon: House },
  { id: "open-play", name: "Open play", mobile: "Open play", icon: CalendarDays },
  { id: "courts", name: "Find courts", mobile: "Courts", icon: MapPin },
  { id: "match", name: "Live scores", mobile: "Match", icon: CircleDot },
  { id: "clubs", name: "Clubs", mobile: "Clubs", icon: UsersRound },
  { id: "leaderboard", name: "Leaderboard", mobile: "Ranks", icon: Trophy },
  { id: "challenges", name: "Challenges", mobile: "Challenges", icon: Target },
  { id: "achievements", name: "Achievements", mobile: "Achievements", icon: Award },
  { id: "tournaments", name: "Tournaments", mobile: "Tournaments", icon: Trophy },
  { id: "profile", name: "My profile", mobile: "Profile", icon: UserRound },
] as const;
const mobileNavigation = navigation.filter((item) => item.id !== "profile" && item.id !== "challenges" && item.id !== "achievements" && item.id !== "tournaments");
type View = (typeof navigation)[number]["id"] | "admin";
type ProfileIntent = { registerNext?: boolean; club?: Club; returnSessionId?: string; hostAfter?: { venue?: Venue } };
type Overlay = { type: "host"; venue?: Venue } | { type: "court"; venue: Venue } | { type: "session"; id: string }
  | ({ type: "onboarding" } & ProfileIntent) | ({ type: "account"; mode: AccountMode } & ProfileIntent) | { type: "edit-profile" } | { type: "guest-name" }
  | { type: "register-club" } | { type: "club-profile"; id: string } | { type: "install" }
  | { type: "battle-inbox" } | { type: "battle-player"; id: string; playerId: string };
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type MatchSelection = { sessionId: string; courtIndex: number };
type HostedSelection = { sessionId: string; courtIndex?: number; focusBattles?: boolean };
type CourtReturn = "hosted" | "session";

const nameKey = "philsa.name.v1";
const samplesKey = "philsa.samples.v1";
const onboardingKey = "philsa.onboarding.seen.v1";

function matchHash(selection: MatchSelection) {
  return `#match=${encodeURIComponent(selection.sessionId)}&court=${selection.courtIndex + 1}`;
}

function Brand({ home }: { home: () => void }) {
  return (
    <button className="brand" type="button" onClick={home} aria-label="PHILSA Racquet Club home">
      <img src="/images/philsa-mark.png" width="44" height="44" alt="" /><span><strong>PHILSA</strong><small>Racquet Club</small></span>
    </button>
  );
}

function CourtStrip({ venues, open }: { venues: Venue[]; open: (venue: Venue) => void }) {
  return (
    <div className="court-strip">
      <div className="court-image">
        <img src="/images/jeddah-court.jpg" alt="" width={900} height={600} />
        <span><MapPin size={14} /> JEDDAH, KSA</span>
      </div>
      <div className="court-list">
        {venues.slice(0, 3).map((venue, index) => (
          <button className="court-row" type="button" key={venue.id} onClick={() => open(venue)}>
            <span className={`mini-icon mini-${index}`}><MapPin size={18} /></span>
            <span><strong>{venue.name}</strong><small>{venue.neighborhood || venue.city}</small></span>
          </button>
        ))}
        {!venues.length && <p className="profile-empty">No courts listed.</p>}
      </div>
    </div>
  );
}

function CourtDirectory({ venues, open, error, loading, retry }: { venues: Venue[]; open: (venue: Venue) => void; error: string; loading: boolean; retry: () => void }) {
  const [search, setSearch] = useState("");
  const [map, setMap] = useState(false);
  const [selected, setSelected] = useState("");
  const filtered = venues.filter((venue) => `${venue.name} ${venue.neighborhood} ${venue.address} ${venue.city ?? "Jeddah"}`.toLowerCase().includes(search.trim().toLowerCase()));
  const location = filtered.find((venue) => venue.id === selected) || filtered[0];

  return (
    <section className="screen">
      <header className="screen-heading"><div><p className="section-kicker"><MapPin size={17} /> SAUDI ARABIA</p><h1>Find a court</h1><p>Get directions and contact venues for available times.</p></div></header>
      <div className="filter-bar">
        <label className="search-box"><Search size={19} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search a venue or neighborhood" aria-label="Search courts" /></label>
        <div className="tabs" aria-label="Court view"><button className="tab" type="button" aria-pressed={!map} onClick={() => setMap(false)}><List size={17} /> List</button><button className="tab" type="button" aria-pressed={map} onClick={() => setMap(true)}><Map size={17} /> Map</button></div>
      </div>
      {error && <div className="load-error" role="alert"><span>{error}</span><button type="button" className="text-link" onClick={retry}>Try again</button></div>}
      {loading && !venues.length && <p role="status">Loading courts…</p>}
      {map && location && <div className="form-panel directory-map">
        <label>Court on map<select value={location.id} onChange={(event) => setSelected(event.target.value)}>{filtered.map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}</select></label>
        <MapPreview key={location.id} query={venueQuery(location)} link={venueMapUrl(location)} name={location.name} />
      </div>}
      <div className="directory-grid">
        {filtered.map((venue, index) => (
          <article className="directory-card" key={venue.id}>
            <div className={`directory-art directory-${index % 2}`} aria-hidden="true"><div className="art-lines" /><span><MapPin size={27} /></span></div>
            <div className="directory-content">
              <span className="level-pill level-0">{venue.type}</span>
              <h2>{venue.name}</h2>
              <p><MapPin size={16} /> {[venue.neighborhood, venue.city ?? "Jeddah"].filter(Boolean).join(", ")}</p>
              <div className="button-row">
                <button className="button button-primary" type="button" onClick={() => open(venue)}>Court details</button>
                {venue.telephone && <a className="button button-secondary" href={`tel:${venue.telephone}`}><Phone size={16} /> Call venue</a>}
              </div>
            </div>
          </article>
        ))}
      </div>
      {!filtered.length && !loading && !error && <div className="empty"><MapPin size={26} /><h3>{search ? "No courts found" : "No courts listed"}</h3>{search && <p>Try searching for another venue or neighborhood.</p>}</div>}
      <div className="community-link"><span className="mini-icon"><UsersRound size={20} /></span><div><strong>Jeddah Pickleball Community</strong><p>Browse sessions from a local organizer.</p></div><a className="text-link" href="https://www.picktime.com/home/jeddahdinkers" target="_blank" rel="noopener noreferrer">View listings</a></div>
    </section>
  );
}

export function Philsa({ today }: { today: string }) {
  const playerData = usePlayerData();
  const [view, setView] = useState<View>("home");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [samples, setSamples] = useState(() => sampleSessions(today));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [venues, setVenues] = useState<Venue[]>([]);
  const [courtsLoading, setCourtsLoading] = useState(true);
  const [courtsError, setCourtsError] = useState("");
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("upcoming");
  const [hostedSelection, setHostedSelection] = useState<HostedSelection>();
  const [notice, setNotice] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [localScoreRevision, setScoreRevision] = useState(0);
  const [matchSelection, setMatchSelection] = useState<MatchSelection>();
  const [courtReturn, setCourtReturn] = useState<CourtReturn>();
  const [matchLocation, setMatchLocation] = useState("");
  const [practice, setPractice] = useState(false);
  const live = useLiveMatches(view === "match" || overlay?.type === "session",
    overlay?.type === "session" && !overlay.id.startsWith("sample-") ? overlay.id : matchSelection?.sessionId, playerData.player?.id);
  const [installPrompt, setInstallPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const firstRequest = useRef<Promise<Session[] | null> | null>(null);
  const lastRequest = useRef(0);
  const checkedOnboarding = useRef(false);
  const { player, clubs, loading: playerLoading, canCreateProfile, profileError, authEnabled, signedIn, status, reloadClubs } = playerData;
  const displayName = player?.display_name ?? (authEnabled ? "" : name);
  const restriction = playerStatusMessage(status);
  const battleViewer = signedIn && !restriction ? player?.id : undefined;
  const battles = usePointsBattles(battleViewer);
  const notifiedBattles = useRef<{ playerId?: string; ids: Set<string> }>({ ids: new Set() });
  const openedBattles = useRef(new Set<string>());
  const liveBattle = battles.current?.invitations.find((invite) => invite.court);
  const incomingIds = battles.incoming.map((invite) => invite.id).join(",");
  const scoreRevision = `${localScoreRevision}:${battles.current?.xp ?? ""}:${battles.current?.balance ?? ""}`;
  const viewingProgress = view === "home" || view === "profile" || view === "challenges" || view === "achievements";
  const progress = usePersonalProgress(viewingProgress ? player?.id : undefined, scoreRevision);
  const tournamentSummaries = useTournamentFeed(view === "home", true)?.data?.tournaments;
  const liveTournament = tournamentSummaries?.find(({ status }) => status === "live");
  useEffect(() => {
    if (notifiedBattles.current.playerId !== battleViewer) notifiedBattles.current = { playerId: battleViewer, ids: new Set() };
    if (!battleViewer || !incomingIds) return;
    const ids = incomingIds.split(",");
    const unseen = ids.filter((id) => !notifiedBattles.current.ids.has(id));
    for (const id of unseen) notifiedBattles.current.ids.add(id);
    if (unseen.length) setNotice(unseen.length === 1 ? "New Points Battle invitation!" : `${unseen.length} new Points Battle invitations!`);
  }, [battleViewer, incomingIds]);
  const viewingMembership = view === "profile" || view === "clubs" || overlay?.type === "club-profile";

  useEffect(() => {
    if (!viewingMembership) return;
    const update = () => { if (!document.hidden) void reloadClubs(); };
    update();
    const timer = window.setInterval(update, 20000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, [viewingMembership, reloadClubs]);

  const refreshCourts = useCallback(async () => {
    setCourtsLoading(true);
    try {
      const response = await fetch("/api/courts", { cache: "no-store" });
      const data = await response.json() as { courts?: Venue[] };
      if (!response.ok || !data.courts) throw new Error("Court directory unavailable");
      setVenues(data.courts);
      setCourtsError("");
    } catch { setCourtsError("The court directory couldn’t be loaded."); }
    finally { setCourtsLoading(false); }
  }, []);

  useEffect(() => { void refreshCourts(); }, [refreshCourts]);

  const refresh = useCallback(async () => {
    const request = ++lastRequest.current;
    try {
      const response = await fetch("/api/sessions", { cache: "no-store" });
      const data = await response.json() as { sessions?: Session[]; error?: string };
      if (!response.ok || !data.sessions) throw new Error(data.error || "Sessions could not be loaded.");
      if (request === lastRequest.current) {
        setSessions(data.sessions);
        setLoadError("");
      }
      return data.sessions;
    } catch (error) {
      if (request === lastRequest.current) setLoadError(error instanceof Error ? error.message : "Sessions could not be loaded.");
      return null;
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    function syncRoute() {
      const hash = window.location.hash.slice(1);
      setCourtReturn(undefined);
      if (hash.startsWith("session=")) {
        setOverlay({ type: "session", id: hash.slice(8) });
      } else if (hash === "hosted" || hash.startsWith("hosted=")) {
        const params = new URLSearchParams(hash);
        const sessionId = params.get("hosted");
        const court = Number(params.get("court"));
        setView("open-play");
        setHostedSelection(sessionId ? { sessionId, courtIndex: Number.isSafeInteger(court) && court > 0 ? court - 1 : undefined,
          focusBattles: params.get("points-battles") === "1" } : undefined);
        setFilter("hosted");
        setOverlay(null);
      } else {
        setHostedSelection(undefined);
        if (hash === "open-play") setFilter((current) => current === "hosted" ? "upcoming" : current);
        setPractice(hash === "practice");
        const params = new URLSearchParams(hash);
        const sessionId = params.get("match");
        if (sessionId) {
          const court = Number(params.get("court"));
          setMatchSelection({ sessionId, courtIndex: Number.isSafeInteger(court) && court > 0 ? court - 1 : 0 });
          setView("match");
        } else {
          if (hash === "match") setMatchSelection(undefined);
          setView(hash === "admin" ? "admin" : hash === "practice" ? "match" : navigation.find((nav) => nav.id === hash)?.id || "home");
        }
        setOverlay(null);
      }
    }

    function captureInstall(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallEvent);
    }

    function appInstalled() {
      setInstalled(true);
      setInstallPrompt(null);
    }

    syncRoute();
    try {
      const savedName = localStorage.getItem(nameKey);
      const savedSamples = JSON.parse(localStorage.getItem(samplesKey) || "{}") as Record<string, string>;
      if (savedName) setName(savedName);
      setSamples((current) => current.map((sample) => savedSamples[sample.id]
        ? { ...sample, joined: true, players: [...sample.players, savedSamples[sample.id]] }
        : sample));
    } catch { /* The app is usable with storage disabled. */ }
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("beforeinstallprompt", captureInstall);
    window.addEventListener("appinstalled", appInstalled);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
    firstRequest.current = refresh();
    const refreshVisible = () => { if (!document.hidden) void refresh(); };
    const interval = window.setInterval(refreshVisible, 30000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("beforeinstallprompt", captureInstall);
      window.removeEventListener("appinstalled", appInstalled);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.clearInterval(interval);
    };
  }, [refresh]);

  useEffect(() => {
    if (view !== "home" || overlay || checkedOnboarding.current || playerLoading || player || profileError || !canCreateProfile) return;
    checkedOnboarding.current = true;
    try { if (localStorage.getItem(onboardingKey)) return; } catch { /* Storage is optional. */ }
    setOverlay((current) => current ?? { type: "onboarding" });
  }, [view, overlay, player, playerLoading, canCreateProfile, profileError]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function saveName(value: string) {
    setName(value);
    try { localStorage.setItem(nameKey, value); } catch { /* Storage is optional. */ }
  }

  function go(next: View, selectedHash = `#${next}`) {
    setView(next);
    setOverlay(null);
    if (!selectedHash.startsWith("#hosted=")) setHostedSelection(undefined);
    if (next === "match") {
      setPractice(selectedHash === "#practice");
      if (!selectedHash.startsWith("#match=")) setMatchSelection(undefined);
    }
    if (window.location.hash !== selectedHash) window.history.pushState(null, "", selectedHash);
    window.scrollTo({ top: 0 });
  }

  function close() {
    if (overlay?.type === "session") {
      const hash = view === "match" && matchSelection ? matchHash(matchSelection) : `#${view}`;
      window.history.replaceState(null, "", hash);
    }
    if (overlay?.type === "onboarding") {
      try { localStorage.setItem(onboardingKey, "1"); } catch { /* Storage is optional. */ }
      if (overlay.returnSessionId) { openSession(overlay.returnSessionId); return; }
    }
    if (overlay?.type === "account" && overlay.returnSessionId) { openSession(overlay.returnSessionId); return; }
    setOverlay(null);
  }

  function openCourtScore(session: Pick<Session, "id" | "venue">, courtIndex: number, backTo?: CourtReturn) {
    const selected = { sessionId: session.id, courtIndex };
    setMatchSelection(selected);
    setMatchLocation(session.venue);
    setCourtReturn(backTo);
    go("match", matchHash(selected));
  }

  function rememberBattle(id: string) {
    if (!battleViewer) return false;
    const key = `philsa.battle-court.${battleViewer}.${id}`;
    if (openedBattles.current.has(key)) return false;
    openedBattles.current.add(key);
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "seen");
    } catch { /* In-memory tracking covers restricted storage. */ }
    return true;
  }

  function openBattleCourt(invite: BattleInvite, automatic = false) {
    if (!invite.court) return;
    const firstVisit = rememberBattle(invite.id);
    if (automatic && (!firstVisit || (view === "match" && !practice && !overlay &&
      matchSelection?.sessionId === invite.sessionId && matchSelection.courtIndex === invite.court.index))) return;
    void refresh();
    openCourtScore({ id: invite.sessionId, venue: invite.court.venue }, invite.court.index);
    if (automatic) setNotice(`Your Points Battle is live on ${invite.court.name}.`);
  }

  const followBattle = useEffectEvent((invite: BattleInvite) => {
    if (!document.hidden) openBattleCourt(invite, true);
  });

  useEffect(() => {
    if (!liveBattle) return;
    const open = window.setTimeout(() => followBattle(liveBattle), 0);
    return () => window.clearTimeout(open);
  }, [liveBattle]);

  function openSessionCourt(session: Session, courtIndex: number, match?: LiveMatch, backTo?: CourtReturn) {
    if (session.owned && !session.endedAt && !match) manageHosted(session.id, courtIndex);
    else openCourtScore(session, courtIndex, backTo);
  }

  function hostedList() {
    setFilter("hosted");
    go("open-play", "#hosted");
  }

  function manageHosted(id: string, courtIndex?: number, focusBattles = false) {
    setFilter("hosted");
    setHostedSelection({ sessionId: id, courtIndex, focusBattles });
    go("open-play", `#hosted=${id}${courtIndex === undefined ? "" : `&court=${courtIndex + 1}`}${focusBattles ? "&points-battles=1" : ""}`);
  }

  async function startHostedMatch(play: PlaySummary, court: HostedCourt, lineup: RosterPlayer[], setup: Omit<DoublesSetup, "players">, battleId?: string) {
    await live.change(play.id, court.index, court.version, {
      action: "start", id: crypto.randomUUID(), rosterIds: lineup.map((player) => player.id), setup, battleId,
    });
    if (battleId) rememberBattle(battleId);
    await refresh();
    openCourtScore(play, court.index, "hosted");
  }

  async function scoreHostedMatch(play: PlaySummary, court: HostedCourt) {
    await refresh();
    openCourtScore(play, court.index, "hosted");
  }

  function closeMatch() {
    if (matchSession && courtReturn === "hosted") { manageHosted(matchSession.id); return; }
    if (matchSession && courtReturn === "session") {
      go("open-play");
      openSession(matchSession.id);
      return;
    }
    if (matchSession) setMatchLocation(matchSession.venue);
    setMatchSelection(undefined);
    if (view === "match") window.history.replaceState(null, "", "#match");
  }

  function startOnboarding(options: ProfileIntent = {}) {
    if (authEnabled && !signedIn) setOverlay({ type: "account", mode: "login", ...options });
    else if (canCreateProfile) setOverlay({ type: "onboarding", ...options });
    else setNotice("Guest profiles aren’t available yet.");
  }

  function requestHost(venue?: Venue) {
    if (playerLoading) { setNotice("Your profile is loading."); return; }
    if (restriction) { setNotice(restriction); return; }
    if (authEnabled && !player) startOnboarding({ hostAfter: { venue } });
    else setOverlay({ type: "host", venue });
  }

  async function authenticate(intent: ProfileIntent, mode: AccountMode, email: string, password: string) {
    const result = await playerData.authenticate(mode, { email, password });
    await refresh();
    if (!result.player) setOverlay({ ...intent, type: "onboarding" });
    else if (intent.returnSessionId) openSession(intent.returnSessionId);
    else if (intent.hostAfter) setOverlay({ type: "host", venue: intent.hostAfter.venue });
    else if (intent.registerNext) setOverlay({ type: "register-club" });
    else if (intent.club) openClub(intent.club);
    else go("profile");
    setNotice(mode === "signup" ? "Your account is ready." : "You’re logged in.");
  }

  async function logOut() {
    setSigningOut(true);
    try {
      await playerData.authenticate("logout");
      saveName("");
      setSessions((current) => current.map((session) => ({ ...session, owned: false, joined: false, hasRecap: false, myJoinPoints: 0 })));
      setScoreRevision((revision) => revision + 1);
      await refresh();
      go("profile");
      setNotice("You’re logged out.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Log out couldn’t be completed.");
    } finally { setSigningOut(false); }
  }

  async function saveProfile(fields: Omit<PlayerFields, "username"> & { username?: string }) {
    if (firstRequest.current) await firstRequest.current;
    const saved = await playerData.savePlayer(fields);
    saveName(saved.display_name);
    if (saved.club_request_status === "pending" && saved.requested_club_id === fields.club_id) {
      setNotice("Club join request sent. Check My Profile for its status.");
    } else setNotice(player ? "Profile updated." : `Welcome to PHILSA, ${saved.display_name}!`);
    if (overlay?.type === "onboarding" && overlay.registerNext) setOverlay({ type: "register-club" });
    else if (overlay?.type === "onboarding" && overlay.returnSessionId) openSession(overlay.returnSessionId);
    else if (overlay?.type === "onboarding" && overlay.hostAfter) setOverlay({ type: "host", venue: overlay.hostAfter.venue });
    else if (overlay?.type === "onboarding" && view !== "match") go("profile");
    else close();
  }

  async function chooseClub(club: Club) {
    if (status === "banned") throw new Error(restriction);
    if (!player) { startOnboarding({ club }); return; }
    const saved = await playerData.savePlayer({ ...player, club_id: club.id });
    setNotice(saved.club_id === club.id ? `${club.name} is now your club.` : `Join request sent to ${club.name}.`);
  }

  async function registerClub(input: ClubRegistration) {
    const club = await playerData.registerClub(input);
    setOverlay({ type: "club-profile", id: club.id });
    setNotice("Club submitted for approval.");
  }

  function openSession(id: string) {
    setOverlay({ type: "session", id });
    if (window.location.hash !== `#session=${id}`) window.history.pushState(null, "", `#session=${id}`);
  }

  function openClub(club: Club) {
    setOverlay({ type: "club-profile", id: club.id });
  }

  async function changeSession(body: Record<string, unknown>) {
    if (firstRequest.current) await firstRequest.current;
    const response = await fetch("/api/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json() as { id?: string; endedAt?: string; awardedPoints?: number; error?: string };
    if (!response.ok || !data.id) throw new Error(data.error || "The session could not be updated.");
    await refresh();
    return { id: data.id, endedAt: data.endedAt, awardedPoints: data.awardedPoints ?? 0 };
  }

  async function host(input: SessionInput) {
    const { id } = await changeSession({ action: "create", ...input });
    saveName(input.host);
    setFilter("upcoming");
    go("open-play");
    openSession(id);
    setNotice("Open play posted!");
  }

  async function endSession(id: string) {
    const { endedAt } = await changeSession({ action: "end", id });
    if (!endedAt) throw new Error("The session could not be ended.");
    setSessions((current) => current.map((session) => session.id === id ? { ...session, endedAt, hasRecap: true } : session));
    if (overlay?.type === "session") void live.refresh();
    setNotice("Session ended.");
    return endedAt;
  }

  async function update(session: Session, action: SessionAction) {
    if (restriction) throw new Error(restriction);
    if (action === "end") { await endSession(session.id); return; }
    const playerName = player?.display_name;
    if (action === "join" && !playerName) throw new Error("Create your player profile to join open play.");
    let awardedPoints = 0;
    if (session.sample) {
      const revised = samples.map((sample) => {
        if (sample.id !== session.id) return sample;
        const players = sampleSessions(today).find((original) => original.id === sample.id)!.players;
        return { ...sample, joined: action === "join", players: action === "join" ? [...players, playerName!] : players };
      });
      setSamples(revised);
      try {
        localStorage.setItem(samplesKey, JSON.stringify(Object.fromEntries(revised.filter((sample) => sample.joined)
          .map((sample) => [sample.id, sample.players.at(-1)]))));
      } catch { /* Storage is optional. */ }
    } else {
      ({ awardedPoints } = await changeSession({ action, id: session.id }));
      if (action === "join" || action === "leave") setScoreRevision((revision) => revision + 1);
    }
    if (action === "join" && playerName) saveName(playerName);
    if (action === "cancel") close();
    setNotice(action === "join" ? awardedPoints ? `You’re on the list! +${awardedPoints} points.` : "You’re on the list!"
      : action === "leave" ? "You left the session." : "Session cancelled.");
  }

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") {
      setInstalled(true);
      setOverlay(null);
    }
    setInstallPrompt(null);
  }

  const demoSessions = samples.map((sample, index) => {
    const venue = venues[index] ?? venues[0];
    return { ...sample, venue: venue?.name ?? "Jeddah demo venue", mapUrl: venue ? venueMapUrl(venue) : googleMaps("Pickleball courts in Jeddah") };
  });
  const allSessions = [...sessions, ...demoSessions];
  const openSessions = sessions.filter((session) => !session.endedAt);
  const listedSessions = openSessions.length ? openSessions : demoSessions;
  const activeSession = overlay?.type === "session" || overlay?.type === "battle-player" ? allSessions.find((session) => session.id === overlay.id) : undefined;
  const battleRoster = (activeSession?.roster ?? []).flatMap<BattlePlayer>((entry) => entry.profileId
    ? [{ id: entry.profileId, name: entry.name, avatar: entry.avatar, username: entry.username, skill: entry.skill }] : []);
  const battleOpponent = overlay?.type === "battle-player" ? battleRoster.find((entry) => entry.id === overlay.playerId) : undefined;
  const activeClub = overlay?.type === "club-profile" ? clubs.find((club) => club.id === overlay.id) : undefined;
  const matchSession = matchSelection ? allSessions.find((session) => session.id === matchSelection.sessionId) : undefined;
  const matchCourtIndex = matchSession && matchSelection && matchSelection.courtIndex < sessionCourts(matchSession).length
    ? matchSelection.courtIndex : 0;
  const activeMatch = matchSession ? live.matches.find((match) => match.sessionId === matchSession.id && match.courtIndex === matchCourtIndex) : undefined;
  const location = matchSession?.venue || matchLocation;
  const displayed = view === "home" ? listedSessions.slice(0, 2)
    : filter === "mine" ? allSessions.filter((session) => session.joined || session.owned || session.hasRecap)
      : filter === "beginner" ? listedSessions.filter((session) => session.level === "Beginner friendly" || session.level === "All levels")
        : listedSessions;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand home={() => go("home")} />
        <nav aria-label="Main navigation" className="side-nav">
          {navigation.map(({ id, icon: Icon, name: label }) => (
            <button key={id} type="button" onClick={() => go(id)} aria-current={view === id ? "page" : undefined}><Icon size={21} strokeWidth={2} /> {label}</button>
          ))}
        </nav>
        <div className="side-bottom">
          <button className="install-link" type="button" onClick={() => setOverlay({ type: "install" })}><span className="mini-icon install-icon"><Smartphone size={18} /></span><span><strong>Install PHILSA</strong><small>Add to your home screen</small></span></button>
          <span className="side-footer">Phil Saudi Racquet Club</span>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="mobile-brand"><Brand home={() => go("home")} /></div>
          <div className="topbar-title">{view === "admin" ? "Administration" : navigation.find((nav) => nav.id === view)?.name}</div>
          <div className="topbar-actions">
            <span className="city"><MapPin size={17} /> <span>Jeddah, Saudi Arabia</span></span>
            <button className="button button-primary top-host" type="button" onClick={() => requestHost()}><Pickleball size={24} /> Host open play</button>
            {battleViewer && <button className="profile-button battle-bell" type="button"
              aria-label={`Points Battle invitations${battles.incoming.length ? `, ${battles.incoming.length} waiting` : ""}`}
              onClick={() => { setOverlay({ type: "battle-inbox" }); void battles.refresh(); }}>
              <Bell size={19} />{battles.incoming.length > 0 && <span className="battle-bell-count" aria-hidden="true">{battles.incoming.length}</span>}
            </button>}
            <button className="profile-button" type="button" aria-label="Player profile" onClick={() => go("profile")}>
              {player || name ? <PlayerPortrait avatar={player?.avatar} name={displayName} size={38} /> : <UserRound size={20} />}
            </button>
          </div>
        </header>
        <main id="main" className="main-content">
          {view === "home" && <>
            {liveTournament ? <TournamentBanner tournament={liveTournament} open={() => go("tournaments")} /> : !!tournamentSummaries?.length &&
              <button type="button" className="button button-secondary tournament-results-link" onClick={() => go("tournaments")}><Trophy size={17} /> Tournament results</button>}
            <section className="clubhouse-intro" aria-labelledby="clubhouse-title">
              <h1 id="clubhouse-title">{displayName ? `Hi, ${displayName}!` : "See you on the court!"}</h1>
              <RankingCard player={player} open={() => go("leaderboard")} challenges={() => go("challenges")} progress={progress}
                create={canCreateProfile || authEnabled ? () => startOnboarding() : undefined} />
            </section>
            <div className="clubhouse-actions">
              <button type="button" onClick={() => requestHost()}><span className="quick-icon quick-host"><Pickleball size={28} /></span><span><strong>Host open play</strong><small>Set the court and time</small></span></button>
              <button type="button" onClick={() => go("match")}><span className="quick-icon quick-score"><Play size={19} /></span><span><strong>Live scores</strong><small>Follow games by location</small></span></button>
            </div>
            <div className="home-grid">
              <section aria-labelledby="home-sessions">
                <div className="section-heading"><div><h2 id="home-sessions">Upcoming open play</h2><p>Grab a spot and get on court.</p></div><button className="text-link" type="button" onClick={() => go("open-play")}>View all</button></div>
                <div className="session-list">{displayed.map((session, index) => <SessionCard key={session.id} session={session} open={() => openSession(session.id)} index={index} />)}</div>
              </section>
              <section aria-labelledby="home-courts">
                <div className="section-heading"><div><h2 id="home-courts">Courts in Jeddah</h2><p>Find a place to play.</p></div><button className="text-link" type="button" onClick={() => go("courts")}>View courts</button></div>
                <CourtStrip venues={venues} open={(venue) => setOverlay({ type: "court", venue })} />
              </section>
            </div>
          </>}
          {view === "open-play" && (hostedSelection ? <HostedPlayDashboard key={`${hostedSelection.sessionId}:${hostedSelection.courtIndex ?? "auto"}`}
            id={hostedSelection.sessionId} initialCourt={hostedSelection.courtIndex} focusBattles={hostedSelection.focusBattles} back={hostedList} start={startHostedMatch}
            score={(play, court) => void scoreHostedMatch(play, court)} end={endSession} recap={() => openSession(hostedSelection.sessionId)} /> : <section className="screen">
            <header className="screen-heading"><div><p className="section-kicker"><CalendarDays size={17} /> PLAY TOGETHER</p><h1>Open play</h1><p>Find a session, join the roster, or start one of your own.</p></div>
              <button className="button button-primary" type="button" onClick={() => requestHost()}><Pickleball size={22} /> Host open play</button></header>
            <div className="tabs play-tabs" aria-label="Filter open play">
              {[["upcoming", "Upcoming"], ["beginner", "Beginner friendly"], ["mine", "My sessions"], ["hosted", "Hosted by me"]].map(([value, label]) =>
                <button key={value} className="tab" type="button" aria-pressed={filter === value} onClick={() => {
                  if (value === "hosted") hostedList();
                  else { setFilter(value); if (filter === "hosted") go("open-play"); }
                }}>{label}</button>)}
            </div>
            {loadError && <div className="load-error" role="alert"><span>{loadError}</span><button className="text-link" type="button" onClick={() => void refresh()}>Try again</button></div>}
            {filter === "hosted" ? <HostedPlayList manage={manageHosted} create={() => requestHost()} /> :
              displayed.length > 0 ? <div className="session-list open-play-grid">
              {displayed.map((session, index) => <SessionCard key={session.id} session={session} open={() => openSession(session.id)} index={index} />)}
            </div> : <div className="empty"><CalendarDays size={26} /><h3>{loading ? "Loading sessions…" : filter === "mine" ? "Your sessions will appear here" : "No sessions at this level"}</h3>
              {!loading && <button className="button button-secondary" type="button" onClick={() => setFilter("upcoming")}>Browse upcoming play</button>}</div>}
          </section>)}
          {view === "courts" && <CourtDirectory venues={venues} loading={courtsLoading} error={courtsError} retry={() => void refreshCourts()}
            open={(venue) => setOverlay({ type: "court", venue })} />}
          {view === "match" && (practice ? <PracticeScorekeeper back={() => go("match")} playerId={player?.id}
            startProfile={() => startOnboarding()} openProfile={() => go("profile")} />
            : <LiveMatchBoard sessions={openSessions} matches={live.matches} scoringSessions={live.scoringSessions} location={location} selectLocation={setMatchLocation}
              loading={loading || live.loading} error={loadError || live.error}
              refresh={() => { void refresh(); void live.refresh(); }} open={openSessionCourt} practice={() => go("match", "#practice")} />)}
          {view === "clubs" && <ClubDirectory clubs={clubs} player={player} restriction={restriction} error={playerData.clubError} retry={() => void playerData.reloadClubs()}
            register={() => player ? setOverlay({ type: "register-club" }) : startOnboarding({ registerNext: true })} select={chooseClub}
            open={openClub} />}
          {view === "leaderboard" && <Leaderboard key={player?.id ?? "guest"} player={player} scoreRevision={scoreRevision} />}
          {view === "challenges" && <ChallengesScreen playerId={restriction ? undefined : player?.id} loading={playerLoading} restriction={restriction}
            progress={progress} create={() => startOnboarding()} browse={() => go("open-play")} openAchievements={() => go("achievements")} />}
          {view === "achievements" && <AchievementsScreen playerId={restriction ? undefined : player?.id} loading={playerLoading} restriction={restriction}
            progress={progress} create={() => startOnboarding()} />}
          {view === "tournaments" && <TournamentsScreen />}
          {view === "profile" && <PlayerProfile player={player} club={clubs.find((club) => club.id === player?.club_id)} sessions={sessions}
            requestedClub={clubs.find((club) => club.id === player?.requested_club_id)} cancelClubRequest={playerData.cancelClubRequest}
            restriction={restriction} canEdit={status !== "banned"} admin={playerData.admin ? () => go("admin") : undefined}
            loading={playerLoading} error={profileError} canCreateProfile={canCreateProfile} edit={() => setOverlay({ type: "edit-profile" })}
            start={() => canCreateProfile ? startOnboarding() : setOverlay({ type: "guest-name" })}
            openSession={openSession} openClub={openClub} browsePlay={() => go("open-play")} browseClubs={() => go("clubs")} retry={() => void playerData.reloadPlayer()}
            browseRecaps={() => { setFilter("mine"); go("open-play"); }}
            logIn={authEnabled && !signedIn ? () => setOverlay({ type: "account", mode: "login" }) : undefined}
            signUp={authEnabled && !signedIn ? () => setOverlay({ type: "account", mode: "signup" }) : undefined}
            logOut={signedIn ? () => void logOut() : undefined} signingOut={signingOut}
            install={() => setOverlay({ type: "install" })} openLeaderboard={() => go("leaderboard")} openChallenges={() => go("challenges")}
            openAchievements={() => go("achievements")} progress={progress} />}
          {view === "admin" && <AdminDashboard allowed={signedIn && playerData.admin} loading={playerLoading} profile={() => go("profile")}
            catalogChanged={(catalog) => {
              if (catalog === "courts") void refreshCourts();
              else void reloadClubs();
              if (catalog === "players") void refresh();
            }} />}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {mobileNavigation.slice(0, 3).map(({ id, icon: Icon, mobile }) => <button key={id} type="button" aria-current={view === id ? "page" : undefined} onClick={() => go(id)}><Icon size={21} />{mobile}</button>)}
        <button className="bottom-host" type="button" onClick={() => requestHost()}><span><Pickleball size={34} /></span>Host</button>
        {mobileNavigation.slice(3).map(({ id, icon: Icon, mobile }) => <button key={id} type="button" aria-label={id === "leaderboard" ? "Ranks leaderboard" : undefined} aria-current={view === id ? "page" : undefined} onClick={() => go(id)}><Icon size={21} />{mobile}</button>)}
      </nav>
      {overlay?.type === "host" && <Dialog key="host" title="Host open play" description="Set the court, time, price and number of player spots." onClose={close}>
        <HostForm today={today} name={displayName} profileName={player?.display_name} venue={overlay.venue} venues={venues} save={host} />
      </Dialog>}
      {overlay?.type === "court" && <Dialog key="court" title={overlay.venue.name} description={overlay.venue.type} onClose={close}><VenueDetails venue={overlay.venue} host={() => requestHost(overlay.venue)} /></Dialog>}
      {overlay?.type === "session" && <Dialog key={overlay.id} title={activeSession?.title || "Open play"} onClose={close}>
        {activeSession ? <SessionDetails session={activeSession} player={player} profileLoading={playerLoading} needsAccount={authEnabled && !signedIn} restriction={restriction} venues={venues}
          createProfile={() => startOnboarding({ returnSessionId: activeSession.id })} matches={live.matches} scoresLoading={live.loading} update={(action) => update(activeSession, action)}
          canScore={!activeSession.endedAt && (activeSession.owned || live.scoringSessions.includes(activeSession.id))}
          openCourt={(index, match) => openSessionCourt(activeSession, index, match, "session")} manage={() => manageHosted(activeSession.id)}
          manageBattles={() => manageHosted(activeSession.id, undefined, true)}
          openPlayer={(playerId) => setOverlay({ type: "battle-player", id: activeSession.id, playerId })} />
          : <div className="dialog-stack"><p>{loading ? "Loading session…" : loadError || "This session is no longer listed."}</p>
            {!loading && loadError && <button className="button button-secondary" type="button" onClick={() => void refresh()}>Try again</button>}</div>}
      </Dialog>}
      {overlay?.type === "battle-player" && <Dialog key={`battle-player:${overlay.playerId}`} title={battleOpponent?.name ?? "Player profile"}
        description={activeSession?.title} onClose={() => openSession(overlay.id)}>
        {activeSession && battleOpponent ? <BattlePlayerProfile person={battleOpponent} viewerId={battleViewer} roster={battleRoster}
          sessionId={activeSession.id} balance={battles.current?.balance} canInvite={activeSession.joined && !activeSession.endedAt && !activeSession.sample}
          offer={async (input) => { await battles.change(input); openSession(activeSession.id); setNotice("Points Battle invitations sent."); }} />
          : <p>This player’s roster profile is unavailable.</p>}
      </Dialog>}
      {overlay?.type === "battle-inbox" && <Dialog key="battle-inbox" title="Points Battle invitations" onClose={close}>
        <BattleInvitations invitations={battles.current?.invitations ?? []} balance={battles.current?.balance} loaded={!!battles.current}
          failed={battles.failed} refresh={() => void battles.refresh()} respond={battles.change} open={openSession} openCourt={openBattleCourt} />
      </Dialog>}
      {view === "match" && !practice && !overlay && matchSelection && matchSession && <Dialog key={`match:${matchSession.id}:${matchCourtIndex}`}
        title={sessionCourts(matchSession)[matchCourtIndex]} description={matchSession.venue} onClose={closeMatch} scorekeeper>
        {matchSession.owned && activeMatch && <button className="text-link hosted-match-return" type="button" onClick={() => manageHosted(matchSession.id)}>Host dashboard</button>}
        {live.loading ? <p role="status">Loading the court score…</p> : <HostedMatch
          session={matchSession} courtIndex={matchCourtIndex} match={activeMatch} playerId={player?.id}
          assignedScorer={live.scoringSessions.includes(matchSession.id)}
          setUp={() => manageHosted(matchSession.id, matchCourtIndex)}
          change={(action, version) => live.change(matchSession.id, matchCourtIndex, version ?? activeMatch?.version ?? 0, action)}
          startProfile={() => startOnboarding()} openProfile={() => go("profile")} />}
      </Dialog>}
      {overlay?.type === "account" && <Dialog key={overlay.mode} title={overlay.mode === "signup" ? "Sign up for PHILSA" : "Log in to PHILSA"} onClose={close}>
        <AccountForm mode={overlay.mode} choose={(mode) => setOverlay({ ...overlay, mode })}
          submit={(email, password) => authenticate(overlay, overlay.mode, email, password)} />
      </Dialog>}
      {overlay?.type === "onboarding" && <Dialog key="onboarding" title="Welcome to PHILSA" onClose={close}>
        <Onboarding name={authEnabled ? "" : name} clubs={clubs} initialClub={overlay.club?.id} signedIn={signedIn} save={saveProfile} skip={close} />
      </Dialog>}
      {overlay?.type === "edit-profile" && player && <Dialog key="edit-profile" title="Edit profile" onClose={close}>
        <ProfileEditor player={player} clubs={clubs} save={saveProfile} />
      </Dialog>}
      {overlay?.type === "guest-name" && <Dialog key="guest-name" title="Edit guest name" onClose={close}>
        <form className="dialog-stack" onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("name")).trim();
          if (!value) return;
          saveName(value);
          close();
          setNotice("Guest name saved.");
        }}>
          <label>Player name<input name="name" defaultValue={name} maxLength={40} required /></label>
          <button className="button button-primary wide"><Check size={17} /> Save name</button>
        </form>
      </Dialog>}
      {overlay?.type === "register-club" && player && <Dialog key="register-club" title="Register a club" description="Submit a Saudi pickleball club for approval and listing." onClose={close}>
        <ClubForm city={player.city} save={registerClub} />
      </Dialog>}
      {activeClub && <Dialog key={activeClub.id} title={activeClub.name} description={`${activeClub.city}, Saudi Arabia`} onClose={close}>
        <ClubProfile club={activeClub} player={player} restricted={!!restriction} join={() => chooseClub(activeClub)} changed={() => void reloadClubs()}
          upload={async (file) => { await playerData.uploadBanner(activeClub.id, file); }} />
      </Dialog>}
      {overlay?.type === "install" && <Dialog key="install" title="Install PHILSA" onClose={close}>
        <div className="dialog-stack">{installed ? <p>PHILSA is already on your home screen.</p>
          : installPrompt ? <button className="button button-primary wide" type="button" onClick={() => void install()}><Smartphone size={18} /> Install app</button>
            : <><p><strong>iPhone and iPad</strong><br />Open PHILSA in Safari, tap Share, and choose Add to Home Screen.</p><p><strong>Android</strong><br />Open PHILSA in Chrome and choose Add to Home screen in the browser menu.</p></>}
        </div>
      </Dialog>}
      {notice && <div className="toast" role="status"><span><Check size={18} /></span>{notice}</div>}
    </div>
  );
}
