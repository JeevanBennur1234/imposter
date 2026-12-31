# Imposter · Who’s lying?

A secret word party game for 3–12 players. Everyone uses their own screen. The group wins by picking an imposter in a blind vote.

**Play live:** [https://imposter-party-gray.vercel.app/](https://imposter-party-gray.vercel.app/)

## Run locally

Use Node.js 22.13 or newer on the Node 22 or 24 LTS line and npm. Run these commands from `imposter`.

```sh
npm ci
npm run dev
```

Open the Vite URL printed in your terminal. With both Supabase variables blank, Vite development runs [PGlite](https://pglite.dev/) in memory on the development server. It uses the same PostgreSQL migrations as Supabase and emulates guest identities locally. No Docker or Supabase account is required for this mode.

1. Enter a name, choose **Create room** and copy the invite link.
2. Paste the link into two fresh tabs at the same origin. Give each player a name and select **Join room** (or press Enter). The invitation opens a join-only screen for the exact invited room; creating a new room requires choosing **Back to home**. Duplicating an existing tab can copy its session.
3. Start the game from the host tab. Switch tabs to play each turn.

Refresh restores a player in the same tab. Select the room code in the header to go home and **Resume** to return. Use **Leave room** in the lobby to free a seat. If the host leaves the lobby, the earliest connected player becomes host. Closing a tab can lose its identity. A local server restart clears all local rooms. Keep the local server on loopback because it trusts the development client’s identity.

## Room chat

Select **Chat** in any room phase. The side panel becomes a bottom sheet on small screens. Both leave the game scrollable. Press Escape in chat to close. The badge counts unseen messages from other players in this tab. The latest 50 messages load first. **Earlier messages** loads older pages, including messages sent before you joined.

Press Enter or Send for plain text (1–500 characters). During secret and discussion the database rejects text containing your own word, ignoring case and repeated whitespace. Voice is not transcribed. Use the microphone on HTTPS or localhost, tap Stop, then Send or Cancel. Recording stops at 60 seconds and rejects files above 2 MiB. The browser chooses WebM/Opus, MP4 or Ogg. If access is denied, enable the site's microphone permission or use text. Retry keeps the original message ID.

Chat uses `public.imposter_chat` for history and sending. Membership, expiry, names and active words come from the database. There are separate per-account minute limits of 150 chat calls including 30 sends and 5 voice preparations. The `imposter-chat:<topic>` channel carries only revision updates. Polling fills gaps and takes over if Realtime disconnects. Vite exposes `/__chat` for JSON and `/__audio` for binary audio only in local mode. The local identity is trusted, so keep Vite on loopback. To force local mode even with hosted values in .env.local, use `npm run dev -- --mode e2e` with both VITE_SUPABASE variables unset in the shell.

Each voice upload reserves `<room topic UUID>/<message UUID>` for 15 minutes. Storage checks membership and the reservation. The RPC verifies ownership, MIME metadata, size and declared duration before publishing. Only posted clips can be signed. The app requests [signed playback URLs](https://supabase.com/docs/guides/storage/buckets/fundamentals) on demand for 90 seconds. Removal blocks new reads and signatures immediately. A previously issued link remains usable until expiry, and already downloaded content cannot be recalled. Room deletion cascades to messages and event rows. The cleanup function removes orphaned objects aged at least 30 minutes through the Storage API, up to 100 every 15 minutes. This covers failed uploads too. Monitor Storage, egress, Realtime and function usage in the Free project. No paid add-on is needed.

## Connect a hosted Supabase project

1. Sign in at the [Supabase dashboard](https://supabase.com/dashboard). Use the dedicated Imposter project if available. Otherwise choose **New project**, select a Free organization, name it **imposter**, generate and privately save a database password, choose a nearby region and wait for provisioning. Stop if a paid upgrade is requested.
2. Keep the Data API enabled for `public`. Never expose the `imposter` schema. Authenticate from the project directory. Complete the browser flow and enter any verification code only in the CLI. These PowerShell examples use Supabase CLI 3.8.0.

```powershell
$projectRef = Read-Host 'Enter the Supabase project reference'
npx.cmd --yes supabase@3.8.0 login
npx.cmd --yes supabase@3.8.0 link --project-ref $projectRef
npx.cmd --yes supabase@3.8.0 migration list --remote=$projectRef
npx.cmd --yes supabase@3.8.0 db push --remote=$projectRef --dry-run --skip-vault
```

3. Check the project name and reference in the CLI output. Proceed only if the dry run includes the expected pending migrations below. An up-to-date project needs no further push. Do not reset an existing database.

| Order | Migration | Purpose |
| --- | --- | --- |
| 1 | [Original word bank](supabase/migrations/202612260001_word_bank.sql) | Six original categories and 60 entries |
| 2 | [Game](supabase/migrations/202612260002_game.sql) | Room state and first version of the RPC |
| 3 | [Online](supabase/migrations/202612260003_online.sql) | Member-only change events, host election, RPC updates, quotas and expiry |
| 4 | [Maintenance](supabase/migrations/202612260004_maintenance.sql) | [Supabase Cron](https://supabase.com/docs/guides/cron) job for cleanup every five minutes |
| 5 | [Curated word bank](supabase/migrations/202612260005_curated_word_bank.sql) | Preserve the original pairs and seed 659 unique pairs across 17 topics and three difficulties; add private deal history |
| 6 | [Word-bank gameplay](supabase/migrations/202612260006_word_bank_gameplay.sql) | Authoritative category/difficulty filtering, randomized word order and no-repeat deals |
| 7 | [Expand word bank](supabase/migrations/202612300001_expand_word_bank.sql) | Add 125 candidate pairs across base categories, with duplicates skipped |
| 8 | [Word variety](supabase/migrations/202612300002_word_variety.sql) | Expand themed pairs and enforce a creator-scoped 500-word rolling cooldown |
| 9 | [Room chat](supabase/migrations/202612310001_room_chat.sql) | Member-only chat, private voice bucket, event stream and cleanup schedule |
| 10 | [Join requests](supabase/migrations/202612310002_join_requests.sql) | Host approval before joining or rejoining a room |
| 11 | [Join request compatibility](supabase/migrations/202612310003_join_requests_word_cooldown.sql) | Retain the creator-scoped 500-word cooldown alongside host approval |

4. Apply pending migrations after confirming the target. Enable pg_cron and pg_net under Database → Extensions and make sure Vault is available.

```powershell
npx.cmd --yes supabase@3.8.0 db push --remote=$projectRef --skip-vault
```

### Deploy voice cleanup and verify

Use the same project reference as the dry run. After the database push, deploy the function. Its dedicated token check runs inside the function, so JWT verification is disabled for this endpoint only. Without a matching token it returns 403. The job makes no requests until both Vault entries exist.

```powershell
npx.cmd --yes supabase@3.8.0 functions deploy cleanup-voice --remote=$projectRef --use-api --no-verify-jwt
[byte[]]$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes) | Set-Clipboard
```

1. In **Edge Functions → Secrets**, save the clipboard value as `CLEANUP_TOKEN`. In **Integrations → Vault**, save that same value as `imposter_cleanup_token`. Create `imposter_project_url` in Vault with `https://<project-ref>.supabase.co` without a trailing slash. Update existing entries instead of adding duplicates. Clear the clipboard with `Set-Clipboard -Value ' '`. The [scheduler](https://supabase.com/docs/guides/functions/schedule-functions) uses pg_cron and pg_net. Leave all database service credentials in the platform's [function secrets](https://supabase.com/docs/guides/functions/secrets). Never put them in Vault, the client, or the repository.
2. Under **Storage**, confirm `imposter-voice` is private with the 2 MiB cap and only audio/webm, audio/mp4 and audio/ogg. Review other policies on storage.objects for broad access. Under **Database → Publications**, confirm both public event tables are in `supabase_realtime`. Under **Integrations → Cron**, check `imposter-cleanup` and `imposter-voice-cleanup` are active. Check **Edge Functions → cleanup-voice → Invocations** for a 200 response after the next quarter hour. A successful Cron run alone doesn't prove HTTP delivery.
3. Run the read-only verification command below. It checks SQL configuration. It cannot test the deployed function secret or browser recording.

```powershell
npx.cmd --yes supabase@3.8.0 db query --remote=$projectRef --read-only --file supabase/verify.sql
```

Check the [Realtime publication](https://supabase.com/docs/guides/realtime/postgres-changes) includes `public.imposter_events` and `public.imposter_chat_events`. Never add private game tables. Expect every value in [the verification query](supabase/verify.sql) to be true. If the publication is missing, enable the events table in Publications. If maintenance cannot run, check availability of the Cron extension before retrying the pending maintenance migration.

### Configure the web app

1. After the security checks pass, open **Authentication → Sign In / Providers**, enable [anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous) if needed and save. Leave protections and rate limits enabled. The CLI configuration in `supabase/config.jsonc` declares only the anonymous sign-in setting for hosted Auth.
2. In **Connect** or **Settings → API Keys**, locate the project HTTPS URL and its [publishable key](https://supabase.com/docs/guides/getting-started/api-keys). Copy `.env.example` to `.env.local` only if the latter does not exist. Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` locally. Never place a service role, secret key, database password or management token in Vite settings or chat.
3. Restart `npm run dev`. The footer should show **Online game**. Run both hosted checks below. For deployment, set the same two variables in the build environment and run `npm run build`. Serve `dist/` over HTTPS. A build without settings deliberately shows **Online setup required**. Neither the production build nor `npm run preview` serves a local game API.

## Hosted verification

Use a dedicated test project. These checks create real anonymous accounts and temporary game rooms. They stop before gameplay when configuration is missing. They never substitute the developer database.

```sh
npm run test:live
npm run test:online
```

- The live SDK test creates four guest sessions. It checks the Realtime change payload, membership and outsider access, private data, conflicting votes, timers, results, replay, a real 50-second heartbeat interruption, session restoration and host handoff.
- The online browser test runs the three-tab scenario against the configured project, including a reload and a second round. It requires Playwright Chromium or the Chrome override described below.
- These runs consume anonymous sign-in quota. Signing out does not delete an anonymous Auth account. Manage test accounts separately from room retention. For a device check, use the public HTTPS URL on separate phones and confirm synchronized phase changes. Localhost invite links only work on the same computer.

## Rules

- New players request to join by room code or invite link; only the current host can approve or deny a request. Pending players cannot access room chat or game data. Removed players must request approval again.
- Room codes contain six characters. Both `K9X42B` and `K9X-42B` are accepted. Invite URLs use `?room=K9X42B`. Names are limited to 16 characters. Duplicate names get a numbered suffix.
- The host picks one imposter or two with at least six players, a discussion of 2, 3 or 5 minutes, one of 17 topical categories (or **Mixed**) and Easy, Medium or Hard difficulty. The expanded word bank spans Indian culture and food, college life, technology, sports, and general international topics alongside the original categories. Every category has eligible pairs at every difficulty.
- Mixed draws across every topic at the selected difficulty. The database chooses the pair, randomizes which word is the majority word, and excludes both individual words from the room creator's previous 250 deals (500 words), even when the creator creates another room or changes game settings. The room keeps its original history owner if the host changes.
- A word is eligible again only after 250 intervening deals. If the selected category and difficulty have no eligible pair, the server rejects the deal instead of repeating words or silently changing the settings. Choose Mixed or another difficulty in the lobby to continue; narrow categories have smaller word pools.
- This history starts when migration 8 is applied, persists for the same guest authentication identity, and expires after 30 days of inactivity. Reloading the same tab retains the identity; opening a new guest session (for example, a new tab after closing the original) creates a separate history.
- Tap to reveal or hide your word. Everyone marks themselves ready, or the host starts discussion early. Describe the word aloud without saying it. The host can pause, resume, add a minute or open voting.
- Vote once for another player. Results open when everyone votes or the host closes voting. The most-voted player decides the outcome. The first player to receive a vote among tied leaders wins the tie. With no votes the imposters win.
- Results show both words, the imposters and each ballot. **New round** deals immediately using the same settings. **Back to lobby** allows roster and settings changes.

## Curated word bank and 500-word cooldown

Migration 8 expands the bank to **4,361 unique unordered pairs and 2,083 distinct words/phrases** across 17 topical categories and three difficulties (verified against all local migrations). Related-word groups are curated offline; SQL combines terms within each group and skips duplicate unordered pairs, ignoring case and edge whitespace. Mixed is a mode, not a stored category.

The game does **not** call an AI model or any additional paid API during gameplay. It selects only from the private database bank and enforces word-level history transactionally. Two related words are dealt each round; both are blocked for the next 250 deals for that creator's authenticated account. History is bounded to 500 recent normalized words per account and shared across the creator's rooms, categories and difficulty settings. The game never silently resets the cooldown when a pool is exhausted.

The 500-word rule is a strict cooldown, not a promise that every narrow category always contains another eligible pair. Use Mixed for the widest available vocabulary. Existing rooms begin accumulating the new history when the migration is installed.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/App.tsx`, `src/screens/`, `src/components/` | Phase navigation, six screens, accessible controls and help |
| `src/hooks/` | Session recovery, polling, actions, stale responses and connection errors |
| `src/types/game.ts` | Strict command types and Zod response validation |
| `src/game/`, `src/utils/` | Results, clock display, invite links and tab storage |
| `src/services/` | Local transport and lazy-loaded Supabase client |
| `supabase/migrations/` | Word pairs and difficulty, private word cooldown history, room membership, host permissions, deadlines, dealing and ballots |
| `dev/` | Vite-only local database and RPC handler |
| `tests/` | Database integration tests, rules and browser flow |

A [PostgreSQL function](https://supabase.com/docs/guides/database/functions) locks the room row during each command. It returns a player-specific view. The private word bank, room deal history and creator history tables have row-level security enabled and no direct player grants; word selection and repeat prevention happen transactionally in the database. A creator-specific row lock serializes deals even across different rooms. Only results include the pair, imposter IDs and full ballots. Realtime sends an opaque topic and revision to room members. The client waits for the Postgres change subscription to be ready and refreshes the current player’s view. Each subsequent event prompts another RPC. A 10-second heartbeat covers missed events. When a subscription is unavailable, the client polls the same backend every 1.5 seconds while visible and every 5 seconds while hidden. Each client renders a countdown locally from the server’s remaining time. The first request after a deadline moves the room into voting.

## Offline word meanings

All 2,083 distinct words in the seeded bank have a short meaning and an example, context note, or topic label. Definitions are displayed only for the current player once they reveal their word; the discussion screen offers a collapsible meaning. The offline glossary combines WordNet 3.1 definitions with curated game-specific explanations (including Indian foods, culture, technology and phrases). See [WordNet license](public/wordnet-license.txt). No API key, dictionary service or AI runtime is needed; no word-selection or repeat-prevention logic changes. When adding new words, also update src/game/wordMeanings.ts; the database coverage test detects missing definitions.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite starts and closes an isolated local server on port 5186. To use installed Chrome instead of downloading Chromium, set `$env:PLAYWRIGHT_CHANNEL = "chrome"` in PowerShell before running the test.

## Operations and limits

- A 45-second heartbeat gap marks a player offline on the next room request. The earliest connected participant takes over if needed. Reloading in the same tab retains the player, word and ballot. A returning host does not displace the replacement. Background tabs can be suspended long enough to trigger handoff.
- Offline players keep their seats during a round. The host can advance the secret phase or close voting. Before the next deal, wait for those players or return to the lobby to remove them. A kicked account needs host approval to rejoin that room. Losing tab storage loses the guest identity.
- The database serializes transitions per room and enforces round numbers and one vote per player. Per account, each minute allows up to 180 requests, 60 changes, 20 join attempts and 5 creates. Failed attempts count. Anonymous accounts can be replaced, so monitor Supabase Auth quotas and configure a compatible CAPTCHA flow before an untrusted public launch.
- Rooms expire after 30 minutes without requests or 12 hours in total. The last lobby departure deletes the room immediately. The scheduled job removes up to 500 expired rooms and up to 500 histories inactive for 30 days per run, and purges stale rate-limit counters. A request against an expired room also removes it. PGlite runs no scheduled jobs.
