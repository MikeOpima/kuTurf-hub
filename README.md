# KuTurf Hub

A platform for booking football pitches in Uganda, shared by many turf operators.
Each turf has its own admin who manages bookings, time slots and payments. Players
book a slot, then share a QR code so their teammates see the same match page.

## Run it locally

You need Node.js 22.18 or newer and Docker.

```sh
npm install
cp .env.example .env.local
docker compose up -d
DATABASE_URL=postgres://kuturf:kuturf@localhost:5432/kuturf npm run migrate up
npm run dev
```

Create the first KuTurf Hub admin, who can then add turfs and their admins at `/admin`.
It prints a temporary password. Running it again for the same number sets a new one.

```sh
DATABASE_URL=postgres://kuturf:kuturf@localhost:5432/kuturf npm run create-platform-admin -- "Your Name" 256772123456
```

## Who can do what

| Role | Access |
| --- | --- |
| KuTurf Hub admin | Every turf, plus adding turfs and resetting passwords, and recording payouts and refunds |
| Turf admin | Everything in their own turf: bookings, pitches, prices, payments, team, settings |
| Turf staff | Their own turf's bookings: walk-ins, cash, check-ins, maintenance blocks, match results |
| Player | Their own bookings: book, add teams and players, share, cancel |
| Anyone with a match link | That match's time, place, teams, players and score |
| Anyone with a team link | That regular team's results, stats and top scorers |

Each player can have three upcoming bookings. On a live site, set `APP_URL` to its public
address so QR codes point to the right place.

## Regular teams

Once a match has started, turf staff can enter its result from the Bookings page. A team is
recognised by its name at that turf, and gets a stats page after three matches with results
(`REGULAR_AFTER` in `src/lib/stats/teams.ts`). A match's page links to the stats of the regular
teams in it. Before the result is in, that needs a booker who has booked for the team before, so
nobody can open a team's stats by borrowing its name.

## Payments

There is no real payment company connected yet. `PAYMENT_PROVIDER` decides what happens:

- `simulator`: players "pay" on a test page that moves no money. For testing only.
- empty: online bookings are confirmed straight away and paid at the turf.

To connect a real company, write another `PaymentProvider` in `src/lib/payments/provider.ts`.
The rules for deposits, late payments, refunds and what each turf is owed stay the same.

Mobile Money goes to KuTurf Hub, which pays turfs and refunds players itself. The site keeps
the records at `/admin/money` but never sends money. A scheduler should call
`POST /api/payments/check` every minute with `Authorization: Bearer <CRON_SECRET>`, to pick up
payments from players who closed the page.

## Demo on Netlify

`netlify.toml` holds the settings. Netlify creates the database and runs the migrations itself.

1. In Netlify, import this repository from GitHub.
2. Before deploying, add the environment variable `DEMO_PASSWORD`, at least 8 characters.
3. Deploy, then open the site. It adds sample turfs, and the sign-in page lists the accounts to try.

Everyone with that password can use the sample accounts, including the KuTurf Hub admin, so never
set `DEMO_PASSWORD` on a site with real bookings. If you add or change it later, deploy again.

## Tests

The tests wipe the database they use, so they only accept one whose name ends in `_test`.

```sh
docker compose exec db createdb -U kuturf kuturf_test   # first time only
TEST_DATABASE_URL=postgres://kuturf:kuturf@localhost:5432/kuturf_test npm test
npm run lint
npm run typecheck
```

## Branches

One branch per feature, with closely related features grouped, each merged into `main` through a pull request.

| Branch | What it covers |
| --- | --- |
| `feature/foundations` | Project setup, database design, double-booking protection |
| `feature/turf-admin` | Sign-in, turf admins and staff, pitches, time slots and prices, walk-ins, maintenance |
| `feature/player-booking` | Availability calendar, booking, teams and players, shared match page and QR code |
| `feature/netlify-demo` | The demo site: Netlify settings, sample turfs and accounts |
| `claude/project-thread-3qj2qb` | Regular teams: match results and stats pages |
| `feature/payments` | Mobile Money deposits, balances, refunds owed, the admin's payments view, payouts to turfs |

## Database

The design is in `migrations/`. Amounts are whole Ugandan shillings. Times are stored
with a time zone, and the weekly timetable is in Africa/Kampala time.
