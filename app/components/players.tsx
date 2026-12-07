"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Check, ChevronRight, CircleDot, ExternalLink, ImagePlus, LockKeyhole, LogOut, MapPin, Pencil, Plus, Search, ShieldCheck, Smartphone, Sparkles, Trophy, UserRound, UsersRound } from "lucide-react";
import { loadMatchHistory } from "@/hooks/use-player-data";
import type { PersonalProgressState } from "@/hooks/use-personal-progress";
import { displayDate, jeddahTime, sessionCourtLabel, type Session } from "@/lib/play";
import { bannerMimeTypes, bannerUploadLimit } from "@/lib/club-banners";
import { foundingClub } from "@/lib/clubs";
import { playerPhotoSourceTypes } from "@/lib/player-photo";
import { preparePlayerPhoto } from "@/lib/prepare-player-photo";
import { avatars, matchCategory, matchCategoryLabels, nameLockDays, saudiCities, skillLevels, type Club, type ClubRegistration, type ClubRequestStatus, type MatchCategory, type MatchResult, type Player, type PlayerAvatar, type PlayerFields, type PlayerSkill } from "@/lib/players";
import { RankingCard } from "./leaderboard";
import { AchievementShelf } from "./achievements";
import { PlayerPortrait } from "./player-art";
import { ClubPeople } from "./club-people";
import { ClubMembership, JoinPolicyOptions } from "./club-membership";

type ProfileDraft = Omit<PlayerFields, "username">;
type SavePlayer = (values: ProfileDraft & { username?: string }) => Promise<void>;

function MatchCategorySelect({ value, choose }: { value?: MatchCategory | null; choose: (category: MatchCategory | null) => void }) {
  return <label>Match category <small>Optional · visible to your session host</small>
    <select value={value ?? ""} onChange={(event) => choose(matchCategory(event.target.value))}>
      <option value="">Open play only / prefer not to say</option>
      <option value="women">{matchCategoryLabels.women}</option>
      <option value="men">{matchCategoryLabels.men}</option>
    </select>
  </label>;
}

function SaudiCity({ label = "City in Saudi Arabia", city, onChange }: { label?: string; city: string; onChange: (city: string) => void }) {
  const listId = useId();
  return (
    <label>{label}
      <input value={city} onChange={(event) => onChange(event.target.value)} list={listId}
        placeholder="Select or type a city" maxLength={60} minLength={2} required />
      <datalist id={listId}>{saudiCities.map((name) => <option key={name} value={name} />)}</datalist>
    </label>
  );
}

function AvatarPicker({ avatar, onChange, fallback = false }: { avatar: PlayerAvatar; onChange: (avatar: PlayerAvatar) => void; fallback?: boolean }) {
  return (
    <fieldset className="avatar-picker">
      <legend>{fallback ? "Emoji fallback" : "Choose an avatar"}</legend>
      <div>{avatars.map(([id, label]) => <button key={id} type="button" aria-pressed={avatar === id} aria-label={label} title={label}
        onClick={() => onChange(id)}><PlayerPortrait avatar={id} size={42} /></button>)}</div>
    </fieldset>
  );
}

function ClubSelect({ clubs, value, active, onChange }: { clubs: Club[]; value: string | null; active?: string | null; onChange: (id: string | null) => void }) {
  const selected = clubs.find((club) => club.id === value);
  return <>
    <label>Your club <small>Optional</small>
      <select value={value || ""} onChange={(event) => onChange(event.target.value || null)}
        aria-describedby={selected?.joinPolicy === "approval" && value !== active ? "club-join-policy-note" : undefined}>
        <option value="">No club yet</option>
        {value && !clubs.some((club) => club.id === value) && <option value={value}>Club unavailable</option>}
        {clubs.filter((club) => !club.status || club.status === "approved" || club.id === value).map((club) => <option key={club.id} value={club.id}>
          {club.name} · {club.city}{club.joinPolicy === "approval" && club.id !== active ? " · Approval required" : ""}
        </option>)}
      </select>
    </label>
    {selected?.joinPolicy === "approval" && value !== active && <p className="dialog-note" id="club-join-policy-note">
      Saving sends a join request to the club’s chairman or creator.</p>}
  </>;
}

export function Onboarding({ name, clubs, initialClub, signedIn, save, skip }: { name: string; clubs: Club[]; initialClub?: string; signedIn: boolean; save: SavePlayer; skip: () => void }) {
  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState(name);
  const [username, setUsername] = useState("");
  const [city, setCity] = useState("");
  const [avatar, setAvatar] = useState<PlayerAvatar>("🐼");
  const [skill, setSkill] = useState<PlayerSkill | null>(null);
  const [club, setClub] = useState<string | null>(initialClub || null);
  const [category, setCategory] = useState<MatchCategory | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step === 1) {
      if (displayName.trim().length < 2) {
        setError("Enter a display name with at least 2 characters.");
        return;
      }
      setStep(2);
      return;
    }
    if (!skill) {
      setError("Choose the level that feels right for you.");
      return;
    }
    if (step === 2) { setStep(3); return; }
    setSaving(true);
    try {
      await save({ display_name: displayName, username, city, avatar, skill_level: skill, club_id: club, match_category: category });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your profile couldn’t be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={advance} className="dialog-stack onboarding-form">
      <div className="onboarding-progress" aria-label={`Step ${step} of 3`}>
        {[1, 2, 3].map((number) => <span key={number} className={step >= number ? "done" : ""} />)}<strong>{step} of 3</strong>
      </div>
      {step === 1 ? <>
        <div className="onboarding-intro"><span className="onboarding-avatar"><PlayerPortrait avatar={avatar} size={46} /></span><div><h3>Make it yours</h3><p>Introduce yourself to the PHILSA crew.</p></div></div>
        <label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)}
          placeholder="What should players call you?" maxLength={40} minLength={2} autoComplete="nickname" required /></label>
        <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)}
          minLength={3} maxLength={24} pattern="[a-zA-Z0-9][a-zA-Z0-9_]{2,23}" autoCapitalize="none" autoComplete="username" required /></label>
        <p className="name-lock-hint"><LockKeyhole size={16} /> Your display name and username are locked for {nameLockDays} days after you save them.</p>
        <AvatarPicker avatar={avatar} onChange={setAvatar} />
      </> : step === 2 ? <>
        <div className="onboarding-intro level-intro"><span className="onboarding-avatar"><Sparkles size={24} /></span><div><h3>Find your level</h3><p>You can change this as your game grows.</p></div></div>
        <fieldset className="skill-options">
          <legend className="sr-only">Skill level</legend>
          {skillLevels.map((level) => <label key={level.value}>
            <input type="radio" name="skill" value={level.value} checked={skill === level.value} onChange={() => setSkill(level.value)} required />
            <span className="skill-number">{level.value}.0</span>
            <span><strong>{level.name}</strong><small>{level.detail}</small></span>
            <Check size={17} className="skill-check" />
          </label>)}
        </fieldset>
      </> : <>
        <div className="onboarding-intro"><span className="onboarding-avatar"><MapPin size={23} /></span><div><h3>Where do you play?</h3><p>Add your Saudi city and, if you have one, your club.</p></div></div>
        <SaudiCity city={city} onChange={setCity} />
        <ClubSelect clubs={clubs} value={club} onChange={setClub} />
        <MatchCategorySelect value={category} choose={setCategory} />
        <p className="onboarding-note">{signedIn ? "Log in on any device to use this profile." : "Your profile is linked to this browser."}</p>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="onboarding-actions">
        {step === 1 ? <button className="button button-secondary" type="button" onClick={skip}>Browse first</button>
          : <button className="button button-secondary" type="button" onClick={() => { setStep(step - 1); setError(""); }} disabled={saving}>Back</button>}
        <button className="button button-primary" disabled={saving}>{step < 3 ? "Continue" : saving ? "Creating profile…" : "Create my profile"}</button>
      </div>
    </form>
  );
}

export function ProfileEditor({ player, clubs, save, changePhoto }: {
  player: Player; clubs: Club[]; save: SavePlayer; changePhoto: (image: Blob | null) => Promise<void>;
}) {
  const [details, setDetails] = useState<PlayerFields>(player);
  const unlock = player.names_locked_until ? new Date(player.names_locked_until) : null;
  const namesLocked = Boolean(unlock && unlock.getTime() > Date.now());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [photoPending, setPhotoPending] = useState(false);
  const [photoMessage, setPhotoMessage] = useState("");
  const [photoError, setPhotoError] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  const photoHint = useId();

  function change<K extends keyof PlayerFields>(key: K, value: PlayerFields[K]) {
    setDetails((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photoPending) return;
    setPending(true);
    setError("");
    try {
      await save(details);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your changes couldn’t be saved.");
    } finally {
      setPending(false);
    }
  }

  async function updatePhoto(file: File | null) {
    setPhotoPending(true);
    setPhotoMessage("");
    setPhotoError("");
    try {
      await changePhoto(file ? await preparePlayerPhoto(file) : null);
      setPhotoMessage(file ? "Profile photo saved." : "Profile photo removed.");
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : "Your profile photo couldn’t be saved.");
    } finally {
      setPhotoPending(false);
    }
  }

  return (
    <form className="dialog-stack" onSubmit={submit}>
      <div className="profile-photo-editor" aria-busy={photoPending}>
        <PlayerPortrait avatar={details.avatar} photoUrl={player.photoUrl} size={76} />
        <div>
          <h3>Profile photo</h3>
          <p id={photoHint}>JPEG, PNG or WebP, up to 12 MB. Your photo appears wherever your avatar is shown.</p>
          <input ref={photoInput} type="file" accept={playerPhotoSourceTypes.join(",")} hidden onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void updatePhoto(file);
          }} />
          <div className="button-row">
            <button className="button button-soft" type="button" aria-describedby={photoHint} disabled={pending || photoPending}
              onClick={() => photoInput.current?.click()}><ImagePlus size={17} /> {photoPending ? "Saving photo…" : player.photoUrl ? "Change photo" : "Upload photo"}</button>
            {player.photoUrl && <button type="button" className="text-link" disabled={pending || photoPending} onClick={() => void updatePhoto(null)}>Remove photo</button>}
          </div>
          {photoError && <p className="form-error" role="alert">{photoError}</p>}
          {photoMessage && <p role="status">{photoMessage}</p>}
        </div>
      </div>
      <AvatarPicker avatar={details.avatar} fallback={!!player.photoUrl} onChange={(value) => change("avatar", value)} />
      <label>Display name<input value={details.display_name} onChange={(event) => change("display_name", event.target.value)} readOnly={namesLocked}
        aria-describedby={namesLocked ? "name-lock-until" : undefined} minLength={2} maxLength={40} autoComplete="nickname" required /></label>
      <label>Username<input value={details.username} onChange={(event) => change("username", event.target.value)} readOnly={namesLocked}
        aria-describedby={namesLocked ? "name-lock-until" : undefined} minLength={3} maxLength={24} autoCapitalize="none" autoComplete="username" required /></label>
      {namesLocked && unlock && <p id="name-lock-until" className="name-lock-hint"><LockKeyhole size={16} />
        Names unlock on {new Intl.DateTimeFormat("en-SA", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(unlock)}.</p>}
      <SaudiCity city={details.city} onChange={(value) => change("city", value)} />
      <label>Skill level<select value={details.skill_level} onChange={(event) => change("skill_level", Number(event.target.value) as PlayerSkill)}>
        {skillLevels.map((level) => <option key={level.value} value={level.value}>{level.value}.0 {level.name}</option>)}
      </select></label>
      <ClubSelect clubs={clubs} value={details.club_id} active={player.club_id} onChange={(value) => change("club_id", value)} />
      <MatchCategorySelect value={details.match_category} choose={(value) => change("match_category", value)} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary wide" disabled={pending || photoPending}><Check size={18} /> {pending ? "Saving…" : "Save changes"}</button>
    </form>
  );
}

export function ClubForm({ city: initialCity, save }: { city: string; save: (club: ClubRegistration) => Promise<void> }) {
  const [city, setCity] = useState(initialCity);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      await save({ name: String(data.get("name")), city, description: String(data.get("description")), website: String(data.get("website")) || null,
        joinPolicy: data.get("joinPolicy") === "approval" ? "approval" : "open" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your club couldn’t be registered.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="dialog-stack">
      <label>Club name<input name="name" placeholder="e.g. Jeddah Dink Crew" minLength={2} maxLength={70} required /></label>
      <SaudiCity label="Club city in Saudi Arabia" city={city} onChange={setCity} />
      <label>About the club <small>Optional</small><textarea name="description" rows={3} placeholder="What should players know about your club?" maxLength={420} /></label>
      <label>Website or social link <small>Optional</small><input name="website" type="url" placeholder="https://…" maxLength={500} /></label>
      <label>How players join<select name="joinPolicy"><JoinPolicyOptions /></select></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary wide" disabled={pending}><Plus size={17} /> {pending ? "Registering…" : "Register club"}</button>
    </form>
  );
}

function ProfileHistory({ playerId }: { playerId: string }) {
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadMore() {
    setLoading(true);
    setError("");
    try {
      const page = await loadMatchHistory(matches.length);
      setMatches((current) => [...current, ...page.items]);
      setMore(page.more);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Match history couldn’t be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void loadMatchHistory(0).then(({ items, more: hasMore }) => {
      if (active) { setMatches(items); setMore(hasMore); }
    }).catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [playerId]);

  return (
    <section className="form-panel profile-panel">
      <h2><Trophy size={19} /> Match history</h2>
      {matches.length > 0 && <ul className="profile-list match-history">
        {matches.map((match) => <li key={match.id}>
          <div><strong>{match.venue} · {match.court}</strong><p>{displayDate(match.played_at)} · {new Date(match.played_at).getFullYear()}</p>
            <small>{match.team_a.join(" & ")} vs {match.team_b.join(" & ")}</small></div>
          <span className="history-score" aria-label={`Score ${match.score_a} to ${match.score_b}`}>{match.score_a}–{match.score_b}</span>
        </li>)}
      </ul>}
      {loading && <p className="profile-empty" role="status">Loading matches…</p>}
      {!loading && !matches.length && !error && <p className="profile-empty">Save a completed match from the scorekeeper to see it here.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!loading && (error || more) && <button type="button" className="button button-secondary" onClick={() => void loadMore()}>{error ? "Try again" : "Load more matches"}</button>}
    </section>
  );
}

function MyClubRequest({ club, status, cancel }: { club?: Club; status: ClubRequestStatus; cancel?: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function clear() {
    if (!cancel) return;
    setSaving(true);
    setError("");
    try { await cancel(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request couldn’t be cleared."); }
    finally { setSaving(false); }
  }

  return <div className="club-request-status">
    <strong>{club?.name ?? "Club join request"}</strong>
    <span className={`admin-badge admin-${status === "pending" ? "pending" : "rejected"}`}>{status === "pending" ? "Awaiting club approval" : "Request declined"}</span>
    {cancel && <button className="text-link" type="button" onClick={() => void clear()} disabled={saving}>
      {saving ? "Saving…" : status === "pending" ? "Cancel request" : "Dismiss request"}
    </button>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

export function PlayerProfile({ player, club, requestedClub, cancelClubRequest, sessions, loading, canCreateProfile, error, restriction, canEdit, admin, edit, start, openSession, openClub, browsePlay, browseRecaps, browseClubs, retry, install, openLeaderboard, openChallenges, openAchievements, progress, logIn, signUp, logOut, signingOut }: {
  player: Player | null; club?: Club; sessions: Session[]; loading: boolean; canCreateProfile: boolean; error: string; edit: () => void; start: () => void;
  openSession: (id: string) => void; browsePlay: () => void; browseRecaps: () => void; browseClubs: () => void; retry: () => void; install: () => void; openLeaderboard: () => void;
  openClub: (club: Club) => void;
  openChallenges: () => void;
  openAchievements: () => void;
  requestedClub?: Club; cancelClubRequest: (clubId: string) => Promise<void>;
  restriction: string; canEdit: boolean; admin?: () => void;
  progress: PersonalProgressState;
  logIn?: () => void; signUp?: () => void; logOut?: () => void; signingOut: boolean;
}) {
  if (!player) return (
    <section className="screen">
      <header className="screen-heading"><div><p className="section-kicker"><UserRound size={17} /> PLAYER PROFILE</p><h1>Your profile</h1></div></header>
      <div className="empty">
        <UserRound size={28} />
        <h3>{loading ? "Loading your profile…" : error || (restriction ? "Account status" : canCreateProfile ? "Make yourself at home" : "You’re playing as a guest")}</h3>
        {!loading && !error && <p>{restriction || (logIn ? "Log in to keep your profile, games, and points on any device." : canCreateProfile ? "Set your skill level and club, then track your upcoming sessions and match results." : "Use a guest name when you host or join open play.")}</p>}
        {!loading && !error && logIn && signUp ? <div className="button-row">
          <button className="button button-primary" type="button" onClick={logIn}>Log in</button>
          <button className="button button-secondary" type="button" onClick={signUp}>Sign up</button>
        </div> : !loading && (canEdit || error) && <button className="button button-primary" type="button" onClick={error ? retry : start}>
          {error ? "Try again" : canCreateProfile ? "Create my profile" : "Edit guest name"}
        </button>}
        {logOut && <button className="text-link" type="button" onClick={logOut} disabled={signingOut}>{signingOut ? "Logging out…" : "Log out"}</button>}
        {admin && <button className="button button-secondary" type="button" onClick={admin}><ShieldCheck size={17} /> Administration</button>}
      </div>
    </section>
  );

  const skill = skillLevels.find((level) => level.value === player.skill_level);
  const requestedClubId = player.requested_club_id;
  const upcoming = sessions.filter((session) => !session.endedAt && (session.joined || session.owned) && Date.parse(session.startsAt) > Date.now());
  const recaps = restriction ? [] : sessions.filter((session) => session.hasRecap);

  return (
    <section className="screen">
      <header className="screen-heading profile-heading">
        <div><p className="section-kicker"><UserRound size={17} /> PLAYER PROFILE</p><h1>Your profile</h1></div>
        {canEdit && <button className="button button-secondary" type="button" onClick={edit}><Pencil size={17} /> Edit profile</button>}
      </header>
      <div className="profile-banner">
        <PlayerPortrait className="profile-portrait" avatar={player.avatar} photoUrl={player.photoUrl} size={78} />
        <div className="profile-identity">
          <span>@{player.username}</span><h2>{player.display_name}</h2>
          <div className="profile-tags"><span><CircleDot size={15} /> {skill?.value}.0 {skill?.name}</span><span><MapPin size={15} /> {player.city}, Saudi Arabia</span></div>
        </div>
      </div>
      {restriction && <div className="load-error" role="status"><span>{restriction}</span><button className="text-link" type="button" onClick={retry}>Check account status</button></div>}
      <RankingCard player={player} open={openLeaderboard} challenges={openChallenges} progress={progress} />
      <AchievementShelf progress={progress.value?.achievements} open={openAchievements} />
      <div className="profile-grid">
        <section className="form-panel profile-panel">
          <h2><CalendarDays size={19} /> Upcoming games</h2>
          {upcoming.length ? <ul className="profile-list">
            {upcoming.map((session) => <li key={session.id}>
              <div><strong>{session.title}</strong><p>{displayDate(session.startsAt)} · {jeddahTime(session.startsAt)}</p><small>{session.venue} · {sessionCourtLabel(session)}</small></div>
              <button className="button button-soft" type="button" onClick={() => openSession(session.id)}>View<span className="sr-only"> {session.title}</span></button>
            </li>)}
          </ul> : <><p className="profile-empty">Your hosted and joined sessions will appear here.</p><button className="text-link" type="button" onClick={browsePlay}>Browse open play</button></>}
        </section>
        <section className="form-panel profile-panel">
          <h2><UsersRound size={19} /> My club</h2>
          {club ? <div className="profile-club"><span className="mini-icon"><UsersRound size={19} /></span><div>
            <button className="text-link" type="button" onClick={() => openClub(club)}>{club.name}<ChevronRight size={15} /></button><p>{club.city}, Saudi Arabia</p></div></div>
            : !player.requested_club_id && <p className="profile-empty">Choose a club from the directory when you’re ready.</p>}
          {requestedClubId && player.club_request_status && <MyClubRequest key={requestedClubId} club={requestedClub}
            status={player.club_request_status} cancel={canEdit ? () => cancelClubRequest(requestedClubId) : undefined} />}
          <button className="text-link" type="button" onClick={browseClubs}>Browse clubs</button>
        </section>
        {recaps.length > 0 && <section className="form-panel profile-panel" aria-labelledby="profile-recaps">
          <h2 id="profile-recaps"><Sparkles size={19} /> Open Play recaps</h2>
          <ul className="profile-list">{recaps.slice(0, 4).map((session) => <li key={session.id}>
            <div><strong>{session.title}</strong><p>{displayDate(session.startsAt)} · {session.venue}</p></div>
            <button className="button button-soft" type="button" onClick={() => openSession(session.id)}>View recap<span className="sr-only">, {session.title}</span></button>
          </li>)}</ul>
          {recaps.length > 4 && <button className="text-link" type="button" onClick={browseRecaps}>See all my sessions <ChevronRight size={15} /></button>}
        </section>}
        <ProfileHistory key={player.id} playerId={player.id} />
      </div>
      <div className="button-row profile-install">
        {admin && <button className="button button-secondary" type="button" onClick={admin}><ShieldCheck size={17} /> Administration</button>}
        <button className="button button-secondary" type="button" onClick={install}><Smartphone size={17} /> Install PHILSA</button>
        {logOut && <button className="button button-secondary" type="button" onClick={logOut} disabled={signingOut}><LogOut size={17} /> {signingOut ? "Logging out…" : "Log out"}</button>}
      </div>
    </section>
  );
}

function ClubJoinAction({ club, player, restricted, pending, disabled, join }: {
  club: Club; player: Player | null; restricted: boolean; pending: boolean; disabled: boolean; join: () => void;
}) {
  if (player?.club_id === club.id) return <span className="club-member"><Check size={16} /> My club</span>;
  if (restricted || (club.status && club.status !== "approved")) return null;
  if (player?.requested_club_id === club.id && player.club_request_status === "pending" && club.joinPolicy === "approval") {
    return <span className="admin-badge admin-pending">Request sent</span>;
  }
  return <button className="button button-soft" type="button" disabled={disabled} onClick={join}>
    {pending ? "Saving…" : club.joinPolicy === "approval" ? "Request to join" : "Join club"}</button>;
}

export function ClubDirectory({ clubs, player, restriction, error, retry, register, select, open }: {
  clubs: Club[]; player: Player | null; error: string; retry: () => void; register: () => void; select: (club: Club) => Promise<void>;
  open: (club: Club) => void;
  restriction: string;
}) {
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = clubs.filter((club) => `${club.name} ${club.city}`.toLowerCase().includes(query));

  async function choose(club: Club) {
    setSaving(club.id);
    setSelectionError("");
    try { await select(club); }
    catch (cause) { setSelectionError(cause instanceof Error ? cause.message : "Your club selection couldn’t be saved."); }
    finally { setSaving(null); }
  }

  return (
    <section className="screen">
      <header className="screen-heading club-heading">
        <div><p className="section-kicker"><UsersRound size={17} /> SAUDI ARABIA</p><h1>Pickleball clubs</h1><p>Find your club or add one to the directory.</p></div>
        {!restriction && <button className="button button-primary" type="button" onClick={register}><Plus size={19} /> Register a club</button>}
      </header>
      <div className="filter-bar"><label className="search-box"><Search size={19} />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by club or city" aria-label="Search clubs" /></label></div>
      {error && <div className="load-error" role="alert"><span>{error}</span><button type="button" className="text-link" onClick={retry}>Try again</button></div>}
      {selectionError && <p className="load-error" role="alert">{selectionError}</p>}
      <div className="directory-grid club-grid">
        {filtered.map((club, index) => <article className="form-panel club-card" key={club.id}>
          <h2><button className="club-card-link" type="button" onClick={() => open(club)} aria-label={`View club ${club.name}`}>
            {club.bannerUrl ? <img className="club-banner" src={club.bannerUrl} alt="" loading="lazy" /> :
              <span className={`mini-icon mini-${index % 2}`}><UsersRound size={21} /></span>}
            <span className="club-card-title">{club.name}<ChevronRight size={18} /></span>
          </button></h2><p className="club-location"><MapPin size={15} /> {club.city}, Saudi Arabia</p>
          {club.description && <p>{club.description}</p>}
          {club.status && club.status !== "approved" && <span className={`admin-badge admin-${club.status}`}>{club.status === "pending" ? "Pending approval" : "Registration rejected"}</span>}
          {!!club.membershipRequests && <span className="admin-badge admin-pending">{club.membershipRequests} join {club.membershipRequests === 1 ? "request" : "requests"}</span>}
          <div className="button-row">
            <ClubJoinAction club={club} player={player} restricted={!!restriction} pending={saving === club.id} disabled={!!saving} join={() => void choose(club)} />
            {club.website && <a className="button button-secondary" href={club.website} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Club link</a>}
          </div>
        </article>)}
      </div>
      {!filtered.length && !error && <div className="empty"><UsersRound size={27} /><h3>{search ? "No matching clubs" : "No clubs listed yet"}</h3><p>{search ? "Try another name or city." : "Register a club to get the directory started."}</p></div>}
    </section>
  );
}

export function ClubProfile({ club, player, restricted, join, upload, changed }: {
  club: Club; player: Player | null; restricted: boolean; join: () => Promise<void>; upload: (file: File) => Promise<void>; changed: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [rosterRevision, setRosterRevision] = useState(0);

  function refreshRoster() { setRosterRevision((value) => value + 1); changed(); }

  async function choose() {
    setJoining(true);
    setJoinError("");
    try { await join(); refreshRoster(); }
    catch (cause) { setJoinError(cause instanceof Error ? cause.message : "Couldn’t join this club."); }
    finally { setJoining(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const form = event.currentTarget;
    setPending(true);
    setError("");
    setStatus("");
    try {
      await upload(file);
      form.reset();
      setFile(null);
      setStatus("Club banner saved.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The banner couldn’t be uploaded."); }
    finally { setPending(false); }
  }

  return <div className="dialog-stack">
    {club.bannerUrl ? <img className="club-banner" src={club.bannerUrl} alt={`${club.name} banner`} />
      : <div className="club-banner club-banner-placeholder" aria-hidden="true">
        {club.id === foundingClub.id ? <img src="/images/philsa-mark.png" alt="" width={84} height={84} /> : <UsersRound size={42} />}
      </div>}
    {club.description && <p>{club.description}</p>}
    {club.status && club.status !== "approved" && <p className="dialog-note">{club.status === "pending" ? "This club will appear in the directory after approval." : "This club registration was rejected."}</p>}
    {club.website && <a className="text-link" href={club.website} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Club website</a>}
    {(!club.status || club.status === "approved") && <div className="club-join-action">
      <p>{club.joinPolicy === "approval" ? "Chairman or creator approval required" : "Open membership"}</p>
      <ClubJoinAction club={club} player={player} restricted={restricted} pending={joining} disabled={joining} join={() => void choose()} />
      {joinError && <p className="form-error" role="alert">{joinError}</p>}
    </div>}
    {club.owned && <details className="club-banner-tools">
      <summary>Manage banner</summary>
      <form className="dialog-stack" onSubmit={submit}>
        <label>Banner image <small>JPEG, PNG or WebP · 4 MB max</small>
          <input type="file" name="banner" accept={bannerMimeTypes.join(",")} onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            setFile(null);
            setStatus("");
            if (selected && (selected.size > bannerUploadLimit || !bannerMimeTypes.some((type) => type === selected.type))) {
              setError("Choose a JPEG, PNG or WebP image up to 4 MB.");
            } else { setError(""); setFile(selected); }
          }} />
        </label>
        <button className="button button-primary wide" disabled={!file || pending}><ImagePlus size={18} /> {pending ? "Uploading…" : club.bannerUrl ? "Replace banner" : "Upload banner"}</button>
        {error && <p className="form-error" role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
      </form>
    </details>}
    {club.managesMembership && <ClubMembership club={club} changed={refreshRoster} />}
    <ClubPeople club={club} revision={rosterRevision} changed={changed} />
  </div>;
}
