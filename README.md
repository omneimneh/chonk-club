# 🐱 Chonk Club

**Lose weight together. Roast each other lovingly.**

A tiny, cute weight-loss club app for you and your friends: a replacement for the WhatsApp group where everyone posts their scale photos. Live at **https://chonk.omneimneh.com**.

- 🎟️ **Invite-only clubs.** Start a club, share the code, friends join with just a name. No emails, no passwords, no OAuth.
- ⚖️ **Weigh-ins** with a funny one-liner from Coach Chonk, confetti when the number goes down, milestones (1%, 2.5%, 5%… lost) and goal celebrations.
- 📊 **Dashboard**: lost so far, current weight, daily streak, club rank, goal progress bar and a weight chart.
- 📣 **Feed**: weigh-ins, milestones, posts and reactions (🔥💪😂🍩👏😱).
- 🏆 **Leaderboard** by % lost (fair for everyone), weekly change, streak or goal progress, with earned titles like *Supreme Shrinker*, *Snack Ambassador* and *Ghost Mode*.
- 📸 **Shareable weekly scoreboard**: a picture with a row per member and a column per week (4–12 weeks), each box the % of starting weight lost that week, plus the total. Share it straight to WhatsApp or save it. Kilos appear only for members who share their weights.
- 🤫 **Privacy**: by default the club only sees percentages; members who share their weights show them on the leaderboard, the members list, their profile, the feed and the scoreboard picture.
- 🎨 **Avatars**: a random cute blob by default, or an AI-drawn one (Kimi draws an SVG from a short description), rate limited. Drawing runs in the background, so members can leave the page while it works.
- 📱 Mobile first, installable (add to home screen), works fine on desktop too.

## How sign-in works

There are no accounts. A device gets a random 256-bit session token when it starts or joins a club; only its SHA-256 is stored.

- **Joining needs the invite code** (8 characters from a 31-letter alphabet, about 40 bits). Join attempts are rate limited per IP, so guessing is hopeless. Admins can rotate the code at any time.
- **The invite code is the key to the club**, so it should stay inside the group. Members trust each other not to impersonate one another.
- **Logging back in** on any phone: the invite code, your name, and your **secret emoji combo** (three emojis in order from a grid of 12, picked when you join and changeable in Club → Signing in). Only a SHA-256 of the combo is stored, and wrong guesses are limited per member (6 an hour, 15 a day). Members from before the combo existed log back in with the code and their name until they set one.
- **Login codes** still work too: a one-time code made on a signed-in device (15 minutes), or a **rescue code** from an admin (24 hours) for anyone who forgets their combo.
- **Admins** (the club creator, plus anyone they promote) can remove members, rotate the invite code and rename the club.
- The database is only reachable through the Worker: RLS is on for every table with no policies, and the browser roles have no grants.

## Stack

| Part | What |
| --- | --- |
| Frontend | Preact + Vite, hand-written CSS, self-hosted Nunito font |
| API | Cloudflare Worker (Hono), served with the static assets from one Worker |
| Database | Supabase Postgres, accessed from the Worker with the secret key |
| AI avatars | Kimi 3 (`kimi-k3`, effort `high`) through Moonshot's Anthropic-compatible API, run by a Durable Object (`AvatarStudio`, one per member) so a 30–150 s drawing survives the phone sleeping; the SVG is rebuilt by a strict allowlist sanitizer and shown through `<img>` |
| Rate limits | Postgres counters (`take_quota`), per IP per day/month, per member per day, and global per day/month |

## Run it yourself

1. Create a Supabase project and run the files in [`supabase/migrations`](supabase/migrations) in order in the SQL editor.
2. Set `SUPABASE_URL`, the account id and your domain in [`wrangler.jsonc`](wrangler.jsonc).
3. Copy `.dev.vars.example` to `.dev.vars` and fill in `SUPABASE_SECRET_KEY`, `KIMI_API_KEY` (optional) and `IP_SALT`.
4. `npm install`, then `npm run build && npx wrangler dev` to run locally on http://localhost:8787.
5. Deploy with `npm run deploy`, and add the three secrets once with `npx wrangler secret put SUPABASE_SECRET_KEY` (and `KIMI_API_KEY`, `IP_SALT`).

The model, its effort (`KIMI_MODEL`, `KIMI_EFFORT`) and the AI limits (`AI_LIMIT_*`) are plain vars in `wrangler.jsonc`. A daily cron cleans old rate-limit rows and expired codes.

## Project layout

```
src/                 Preact app (screens/, components/, api.ts, styles.css)
worker/              Cloudflare Worker: API routes, stats, SVG sanitizer, Kimi client, avatar Durable Object, quips
supabase/migrations  Database schema
public/              Icons, manifest, security headers
scripts/icons.mjs    Renders PNG icons from the SVG favicon
```
