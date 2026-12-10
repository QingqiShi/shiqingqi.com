# trip-planner

A standalone Next.js app for planning trips. It is deployed from this monorepo
as its **own Vercel project**, separate from the main `web` site.

- **Locale:** English and Chinese routes under `src/app/[locale]`: English has
  no prefix (`/<trip id>`), Chinese is at `/zh` (`/zh/<trip id>`). App text uses inline
  `t({ en, zh })` (see the `i18n-patterns` skill). Trip content stays in the
  trip's own language, with a `lang` where it differs from the page.
- **UI:** the repo's StyleX design system, `@tuja/ui` (see the `styling`
  skill). The app sits in a `TabView` (Trips, Settings), and the list of trips
  sits beside the open trip in a `NavigationSplitView`.
- **Data:** trips are documents in Postgres: one row in `trips`, and one row
  in `trip_revisions` for each save. The path of a trip is the id of its row
  in `trips`. Pages read trips through `src/trips/get-trips.ts`, which
  returns only the trips that the viewer can open. The real trips exist only
  in the deployed database, not in the repository.
- **Access:** a trip shows only to its members (`trip_members`). The app
  runs as the database role `trips_app`, and row-level security lets that
  role see only the trips of the user in `trips.user_id`. A visitor who is
  not signed in goes to `/sign-in`; a user who is not a member gets a 404.
- **Invites:** an owner makes an invite link in the Share panel of a trip.
  The link is `/invite/<token>`. Whoever opens it signs in or signs up, and
  then joins the trip as an editor. A link works for one person and for 7
  days. The database stores only the hash of its token, so the link is shown
  once, when it is made. The Share panel also lists the members, and the
  owner can remove an editor there.

## Develop

```bash
pnpm --filter trip-planner dev   # port: node scripts/get-worktree-port.mjs 100
```

Unless `TRIPS_DATABASE_URL` is set, `pnpm dev` starts its own database in
`.trips-db/`, with the made-up sample trip. After a change to
`src/db/schema.ts`, run `pnpm trips:generate` to make the migration.

In that database, each user who signs up at `/sign-in` becomes an owner of the
made-up sample trip at `/00000000-0000-4000-8000-000000000001`; the emailed
code is in `.trips-mail/`. A user whose address starts with `guest` gets no
trip, so you can use it to try an invite. Use the sample trip for tests and
screenshots, because the real trips show bookings and phone numbers.

```bash
pnpm --filter trip-planner test:e2e   # builds, then serves the build with a database in memory
```

The Playwright specs in `e2e/` sign up, step through the days of the sample
trip, read it again with no network, and join it from an invite link.

## Maps

Each day shows an at-a-glance route map, plus an expandable map on every nav
leg. The user can ask the assistant for a map of some places at a time of the
day, and the Map view of a trip shows every place, city by city. All of these
maps use the [Maps JavaScript API](https://developers.google.com/maps/documentation/javascript),
because, unlike the Embed API, it has dark colours.

- **Places:** the location of a place belongs to the trip, not to each
  viewer. When a place enters the trip, the server looks it up once with
  [Places API (New)](https://developers.google.com/maps/documentation/places/web-service/op-overview):
  a free IDs-only Text Search, then Place Details Essentials for the point.
  It stores the place id and the point in the trips database (`trip_places`),
  so every device reads the same copy.
- **Expiry:** Google allows storing the point for 30 days. A daily cron clears
  older points, and the next read looks them up again by place id.
- **Pins:** a place's pin comes from its own `category`, which whoever adds
  the place sets.
- **Cities:** a city takes the name that most of its days share. When the
  days do not agree on a name, the city has none and goes by its days.
- **Routes:** routes come from the
  [Routes API](https://developers.google.com/maps/documentation/routes), in
  the browser. Google does not allow storing them, so the browser asks for a
  route once per visit, when its map comes near the screen.
- **Fallback:** when Google denies a route or the Maps JavaScript API, the
  map falls back to the
  [Maps Embed API](https://developers.google.com/maps/documentation/embed).
  It has no usage charge and shows light colours in both themes.

To enable the maps locally, set `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY` in `.env.local`
(see `.env.example`):

1. Google Cloud console → enable **Maps Embed API**, **Maps JavaScript API**
   and **Routes API**.
2. Create an API key, then restrict it to your domain(s) (HTTP referrers) **and**
   to those three APIs — the key is public (it ships in the page), so the
   referrer restriction is what protects it.
3. Add the same key as an env var in the Vercel project for production.

The server looks up places with a second key, `TRIPS_GOOGLE_PLACES_KEY`,
which is restricted to **Places API (New)** and never sent to the browser.
Without it, as in local development and the tests, no place is looked up and
the maps show no pins. The daily cron that clears old points needs
`CRON_SECRET` in the Vercel project.

Without a public key the maps are hidden, and navigation falls back to Google
Maps deep links. There is no embedded preview, and everything else works.

## Deploy (Vercel)

This app is a second Vercel project pointing at the same Git repo:

- **Root Directory:** `apps/trip-planner`
- **Framework preset:** Next.js (auto-detected)
- **Install Command:** `pnpm install` (run at repo root; inherited)
- **Build Command:** `buildCommand` in `vercel.json`. On a preview or
  production deployment it first runs `pnpm trips:migrate`, which applies the
  migrations.
- **Database:** a Neon project with the branches `main` (production) and
  `preview`. Set `TRIPS_DATABASE_URL` (pooled) and
  `TRIPS_DATABASE_URL_UNPOOLED` for each of the two environments. With the
  repository variable `TRIPS_NEON_PROJECT_ID`, a daily workflow makes
  `preview` a copy of `main` again.
- **Font:** set `LICENSED_FONTS_READ_WRITE_TOKEN` so the build downloads the
  licensed Haffer font; without it the app uses the fallback font.

The **Ignored Build Step** is committed as `ignoreCommand` in `vercel.json`.
It runs `scripts/vercel-ignore-build.sh`, which skips the build when no
change since the last production deployment (on a preview, since the merge
base with `master`) reaches this app or its workspace dependencies. It takes
effect from the second deploy onward: the first deploy always builds.
