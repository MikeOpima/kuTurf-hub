-- Up Migration

-- Lets one exclusion constraint combine pitch equality with time overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name         VARCHAR(120) NOT NULL,
    phone_msisdn      VARCHAR(12) NOT NULL UNIQUE CHECK (phone_msisdn ~ '^256[0-9]{9}$'),
    email             VARCHAR(150) UNIQUE,
    password_hash     TEXT NOT NULL,
    -- Runs KuTurf Hub itself. Turf roles live in turf_members.
    is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One venue run by one operator.
CREATE TABLE turfs (
    id                        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name                      VARCHAR(120) NOT NULL,
    slug                      VARCHAR(80) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    location_name             VARCHAR(150) NOT NULL,
    map_url                   TEXT,
    contact_phone             VARCHAR(12) CHECK (contact_phone ~ '^256[0-9]{9}$'),
    cancellation_notice_hours SMALLINT NOT NULL DEFAULT 24 CHECK (cancellation_notice_hours >= 0),
    is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Who can manage which turf. An admin of one turf has no access to another.
CREATE TABLE turf_members (
    turf_id    BIGINT NOT NULL REFERENCES turfs(id) ON DELETE CASCADE,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       VARCHAR(10) NOT NULL CHECK (role IN ('ADMIN', 'STAFF')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (turf_id, user_id)
);
CREATE INDEX turf_members_user_idx ON turf_members (user_id);

CREATE TABLE pitches (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turf_id           BIGINT NOT NULL REFERENCES turfs(id),
    name              VARCHAR(100) NOT NULL,
    pitch_size        VARCHAR(20) NOT NULL CHECK (pitch_size IN ('5_A_SIDE', '7_A_SIDE', '11_A_SIDE')),
    default_price_ugx INTEGER NOT NULL CHECK (default_price_ugx >= 0),
    deposit_percent   SMALLINT NOT NULL DEFAULT 50 CHECK (deposit_percent BETWEEN 0 AND 100),
    has_floodlights   BOOLEAN NOT NULL DEFAULT TRUE,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (turf_id, name)
);

-- Weekly timetable and prices, in Africa/Kampala time. A duration instead of an
-- end time lets a slot finish at or after midnight.
CREATE TABLE time_slots (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pitch_id         BIGINT NOT NULL REFERENCES pitches(id) ON DELETE CASCADE,
    day_of_week      SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0 = Sunday
    start_time       TIME NOT NULL,
    duration_minutes SMALLINT NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 480),
    price_ugx        INTEGER NOT NULL CHECK (price_ugx >= 0),
    rate_tier        VARCHAR(20) NOT NULL DEFAULT 'STANDARD'
                     CHECK (rate_tier IN ('OFF_PEAK', 'STANDARD', 'PEAK_FLOODLIGHT', 'WEEKEND')),
    is_available     BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (pitch_id, day_of_week, start_time)
);

-- Online bookings, checkout holds, walk-ins and maintenance blocks.
CREATE TABLE bookings (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pitch_id        BIGINT NOT NULL REFERENCES pitches(id),
    booked_by       BIGINT REFERENCES users(id), -- the player; empty for walk-ins and maintenance
    created_by      BIGINT NOT NULL REFERENCES users(id),
    customer_name   VARCHAR(120),
    customer_phone  VARCHAR(12) CHECK (customer_phone ~ '^256[0-9]{9}$'),
    booking_type    VARCHAR(12) NOT NULL DEFAULT 'ONLINE'
                    CHECK (booking_type IN ('ONLINE', 'WALK_IN', 'MAINTENANCE')),
    status          VARCHAR(10) NOT NULL
                    CHECK (status IN ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
    starts_at       TIMESTAMPTZ NOT NULL,
    ends_at         TIMESTAMPTZ NOT NULL,
    hold_expires_at TIMESTAMPTZ,
    -- Copied at booking time so later price changes don't alter it.
    total_ugx       INTEGER NOT NULL CHECK (total_ugx >= 0),
    deposit_ugx     INTEGER NOT NULL CHECK (deposit_ugx >= 0),
    -- Unguessable id in the team page's link and QR code. Replace it to revoke a link.
    share_token     UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    checked_in_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at),
    CHECK (deposit_ugx <= total_ugx),
    CHECK (status <> 'HELD' OR hold_expires_at IS NOT NULL),
    CHECK (booking_type <> 'ONLINE' OR booked_by IS NOT NULL),
    -- [) means a 19:00 match can follow one that ends at 19:00.
    CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
        pitch_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status IN ('HELD', 'CONFIRMED'))
);
CREATE INDEX bookings_booked_by_idx ON bookings (booked_by, starts_at);
CREATE INDEX bookings_hold_expiry_idx ON bookings (hold_expires_at) WHERE status = 'HELD';

-- What the team page shows.
CREATE TABLE booking_teams (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    name       VARCHAR(80) NOT NULL,
    UNIQUE (booking_id, name)
);

CREATE TABLE booking_players (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id    BIGINT NOT NULL REFERENCES booking_teams(id) ON DELETE CASCADE,
    name       VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX booking_players_team_idx ON booking_players (team_id);

-- The spec's mobile_money_transactions, widened to include cash balances.
-- REFUND_DUE covers money that arrives after the hold expired and the slot was
-- taken: the payment is kept on record and the turf admin sees it is owed back.
CREATE TABLE payments (
    id                      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id              BIGINT NOT NULL REFERENCES bookings(id),
    method                  VARCHAR(15) NOT NULL CHECK (method IN ('MTN_MOMO', 'AIRTEL_MONEY', 'CARD', 'CASH')),
    purpose                 VARCHAR(10) NOT NULL CHECK (purpose IN ('DEPOSIT', 'BALANCE', 'FULL')),
    amount_ugx              INTEGER NOT NULL CHECK (amount_ugx > 0),
    payer_msisdn            VARCHAR(12) CHECK (payer_msisdn ~ '^256[0-9]{9}$'),
    status                  VARCHAR(12) NOT NULL DEFAULT 'PENDING'
                            CHECK (status IN ('PENDING', 'SUCCESSFUL', 'FAILED', 'REFUND_DUE', 'REFUNDED')),
    reference_id            UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(), -- ours; stops duplicate charges
    provider                VARCHAR(30),
    provider_transaction_id VARCHAR(120),
    raw_webhook_payload     JSONB,
    recorded_by             BIGINT REFERENCES users(id), -- the staff member who took cash
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (method <> 'CASH' OR recorded_by IS NOT NULL),
    UNIQUE (provider, provider_transaction_id)
);
CREATE INDEX payments_booking_idx ON payments (booking_id);

-- Down Migration

DROP TABLE payments, booking_players, booking_teams, bookings, time_slots,
           pitches, turf_members, turfs, users;
