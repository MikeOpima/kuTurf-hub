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
| KuTurf Hub admin | Every turf, plus adding turfs and resetting passwords |
| Turf admin | Everything in their own turf: bookings, pitches, prices, team, settings |
| Turf staff | Their own turf's bookings: walk-ins, check-ins, maintenance blocks |
| Player | Their own bookings: book, add teams and players, share, cancel |
| Anyone with a match link | That match's time, place, teams and players |

Until Mobile Money is connected, online bookings are confirmed straight away and paid at
the turf, and each player can have three upcoming bookings. On a live site, set `APP_URL`
to its public address so QR codes point to the right place.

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
| `feature/payments` | Mobile Money deposits, balances, refunds owed, the admin's payments view, SMS confirmations |

## Database

The design is in `migrations/`. Amounts are whole Ugandan shillings. Times are stored
with a time zone, and the weekly timetable is in Africa/Kampala time.
