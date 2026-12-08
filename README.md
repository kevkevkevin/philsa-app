# PHILSA Racquet Club

A mobile-first pickleball web app for Saudi Arabia. Players can create a profile, register or choose a club, host and join open play, find Jeddah courts, and record doubles matches.

## Run locally

Use Node.js 22.13 or later. Install the locked dependencies and build once so Wrangler has the local database configuration.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_thin_tombstone.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_session_courts.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_live_court_matches.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_guest_player_profiles.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_hosted_play_and_club_banners.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0005_player_leaderboard.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0006_end_open_play.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0007_open_play_price_and_points.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0008_accounts_and_name_lock.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0009_session_scorers.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0010_club_chairman.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0011_site_admin.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0012_club_join_approval.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0013_xp_and_points_battles.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0014_admin_deletions.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0015_weekly_challenges.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0016_tournaments.sql
npm run dev
```

Apply each D1 migration once, in order. Open the local URL printed by Vinext. On a phone, PHILSA can be added to the home screen from the supported browser’s install menu.

## Deploy on Vercel

Import the GitHub repository as a Next.js project. Connect a Turso SQLite database with `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for Production, and a private Vercel Blob store for club banners. The production build applies pending SQL migrations automatically. Use a separate database for preview deployments and run `npm run db:migrate:vercel` against it before testing writes. An existing Cloudflare Sites deployment continues to use its own D1 and R2 storage.

## Data

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to enable email and password accounts. In Supabase Authentication → Sign In / Providers, enable email and sign-ups and turn off Confirm email for immediate sign-in. Supabase authenticates accounts while the app database stores profiles, club listings, game history, and sessions. Local installs without authentication settings use browser guest profiles.

On first sign-in from a browser with an existing guest profile, the account keeps that browser’s profile and game records. After that, log in with the same account to use the profile on another device. Display names and usernames lock for 30 days when first set and after either name changes. Existing profiles start their lock when migration 0008 runs.

In **My profile → Edit profile**, players can upload, replace, or remove their profile photo. Photo uploads accept JPEG, PNG, or WebP up to 12 MB and save a square thumbnail. The selected emoji appears when there is no profile photo.

Club banners appear in the directory, on the club page, and in the profile’s My club section. The club chairman or creator can upload or replace a banner under **Manage banner**. The recommended size is 1500 × 500 px, and the form previews the crop. Clubs can allow immediate joins or require approval by the creator or chairman. Players can select a club during onboarding or from the directory and track or cancel a join request in My Profile. A pending request keeps any current membership active. Changing a club to open membership applies to new joins. Earlier requests stay available for review. The club creator can name a member as chairman and is the default chairman for player-registered clubs.

PHILSA administrators use **My profile → Administration** after signing in again with an authorized Supabase account. Grant the account `philsa_admin: true` in Supabase Auth app metadata via a trusted administrative session. The app verifies that role with Supabase on each admin request. This role gives access to PHILSA’s admin dashboard. Player accounts activate when they sign up. Admins can ban, restore, or delete players, approve, reject, or delete registered club listings, and add, edit, remove, or restore public courts. Deleting a player removes their PHILSA profile, revokes PHILSA sessions, blocks their existing Supabase identity from signing in to PHILSA, and ends any Open Play they host. Shared results and club listings are retained. Deleting a club clears its memberships and pending join requests.

Open-play sessions, court lists, rosters, live scores, and completed session games use the app database. The open-play host controls check-in, match lineups, and the shared score. Club banners use private object storage. The profile reads upcoming games from the shared roster. The practice scorekeeper stores its current match on the device. The court directory links to venue contacts and maps for availability and bookings. Session times use Asia/Riyadh.

Leaderboard scores start at 200. A completed match started from the hosted roster with four checked-in player profiles adds 10 points to each winner and subtracts 10 from each opponent. Standings use each player's current profile level and begin with matches played after the feature launches. Beginner includes Novice, and Advanced includes Dink Wizard. Score corrections update the standings, and completed ranked results are kept if the host cancels the session listing.

Open-play details show the host and joined players. Hosts list a price per player in SAR, including free sessions. Each player earns 10 XP per completed hosted game, win or lose. Every 100 XP earns a level. Past ranked games count toward XP. Verified participants who registered for Open Play earn 5 Battle Points after playing their first completed game in a session. Existing point balances are carried over to the Battle Points wallet, with a minimum starting balance of zero. Battle Points are in-app only.

Players can open **Challenges** from their profile or Clubhouse. First Dink awards 20 XP for completing one hosted game during the week. Triple Rally awards 30 XP for completing three, and Court Hopper awards 40 XP for completing games at two different Open Plays. Rewards are automatic and calculated from completed hosted games. Weeks start Sunday at 12:00 a.m. Riyadh time. Completing a game in consecutive weeks extends the weekly streak. Earlier games count when a verified completion date is available.

The profile shows unlocked achievement badges. Open **Achievements** from the profile or Challenges to see every badge and its progress. Badges unlock automatically from verified hosted games, ranked wins, the player’s longest weekly streak, a full set of weekly challenges completed in one week, and confirmed Points Battle wins. Existing verified results count.

When the host ends an Open Play, each participant can open **My profile → Open Play recaps** or select the ended session under **My sessions**. The recap lists their completed games and scores, XP earned, and current progress toward their next badge. Weekly challenge XP appears on the session where they reached the goal. Players can share or download a PNG summary for their club or friends.

In **Administration → Tournaments**, admins set up a draft in three steps. Choose clubs or named teams, fill in the players and doubles pairs, then preview the bracket. Clubs can enter multiple pairs. The roster picker lists members of the selected registered club and accepts manually entered names. Drafts support 2 to 16 pairs in total, and admins can activate one event at a time. Round robin schedules each pair against every other pair. Single elimination uses roster order for seeding, assigns byes, and advances winners after each confirmed score. Games are to 11, 15, or 21 and must be won by two. While a tournament is live, the Home banner links to its public match board. Both the public page and final archive show players’ club labels, match scores, and play time. Pair totals use finalized matches. Round robin ties are ranked by wins, point difference, then points scored, with exact ties sharing a place.

Admins can assign an active PHILSA player as scorer for a named tournament court before or during play. The assignment applies to every match on that court until the admin changes or removes it. Assigned scorers open **Tournaments → Live scores** and choose **Keep score** on their court. They can record rallies, enter a score, undo a change, and confirm the final result. The court uses the same doubles serve rotation as Open Play. Spectators can open the court to follow the score and player positions.

**Publish final results** opens Pair Stats automatically and shows the champions above the results. Admins can add or replace a photo for each winning pair after publishing.

To invite someone to a Points Battle, open their profile from the Joined players list in an Open Play you both joined. Pick the other two doubles players and a stake of 5, 10, or 20 Battle Points per player. Each invited player gets an in-app notification. All four players must accept within two hours. A player's stake is held when they accept. Hosts see fully accepted lineups in **Manage Points Battles**. Once the players are checked in and available, the host picks a free court and taps **Start Points Battle** for a game to 11, or uses the match setup form to customize the scoring target and first server. Each player’s open app goes to that live court when the match starts. Players can also reach the court from their battle inbox. The court shows a red **POINTS BATTLE** banner for everyone watching.

Open **Start match** from a court or **Hosted by me → Manage** to set up a match. The host checks in players on the session roster, then picks four or uses Smart matchmaking. Suggestions give priority to players with fewer games and balance the teams by skill rating. The host can filter for women’s or men’s doubles and choose who serves and receives first.

The court board shows every court, its players, and its current score. Only the host can start matches or assign a registered participant as the session scorer. The host and assigned scorer can record rallies, undo a score change, or enter both team scores and select the serving player. A valid winning score completes the match and updates its result. For a Points Battle the host or scorer confirms the payout, the winning team splits the pot equally, and the score locks. Declining, withdrawing, expiry before play, or cancellation refunds held points.

Ending a session closes the roster and scorekeeper, marks ongoing matches unfinished, and keeps completed games in the host dashboard. Hosts can reopen the results from **Open play → Hosted by me**.

## Artwork

The club supplied the PHILSA mark. The banner and directory illustration were made with built-in ImageGen and saved in [public/images](public/images).

The bundled portraits use [DiceBear Adventurer](https://www.dicebear.com/styles/adventurer/), based on artwork by Lisa Wischofsky and licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). PHILSA selected the seeds and background colors, removed the SVG metadata, and applies a circular crop in the app.

- `pickleball-hero.jpg` prompt — Create a playful 3D product render of a floating ultramarine pickleball paddle with an off-white stripe, an acid-lime perforated pickleball, and subtle sparkles on a cobalt studio court. Concentrate all objects on the right half and leave the left open for a heading. Use tactile molded rubber, top-left lighting, and no lettering, people, or logos.
- `jeddah-court.jpg` prompt — Create an editorial overhead photograph of a generic coastal Jeddah pickleball court with an ultramarine playing surface, seafoam apron, white court lines, a net, and palm shadows in warm late-afternoon light. Include no people, signs, or logos.
