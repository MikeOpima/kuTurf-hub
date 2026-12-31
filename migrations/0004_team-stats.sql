-- A team that keeps its history at one turf, however many bookings it plays in.
CREATE TABLE teams (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turf_id     BIGINT NOT NULL REFERENCES turfs(id),
    name        VARCHAR(80) NOT NULL,
    -- Unguessable id in the stats page's link, because the page can name players.
    share_token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX teams_turf_name_idx ON teams (turf_id, LOWER(name));

-- One result per booking.
CREATE TABLE match_results (
    booking_id  BIGINT PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
    recorded_by BIGINT NOT NULL REFERENCES users(id),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE match_sides (
    booking_id BIGINT NOT NULL REFERENCES match_results(booking_id) ON DELETE CASCADE,
    side       VARCHAR(4) NOT NULL CHECK (side IN ('HOME', 'AWAY')),
    team_id    BIGINT NOT NULL REFERENCES teams(id),
    goals      SMALLINT NOT NULL CHECK (goals >= 0),
    yellows    SMALLINT NOT NULL DEFAULT 0 CHECK (yellows >= 0),
    reds       SMALLINT NOT NULL DEFAULT 0 CHECK (reds >= 0),
    corners    SMALLINT NOT NULL DEFAULT 0 CHECK (corners >= 0),
    penalties  SMALLINT NOT NULL DEFAULT 0 CHECK (penalties >= 0),
    subs       SMALLINT NOT NULL DEFAULT 0 CHECK (subs >= 0),
    PRIMARY KEY (booking_id, side),
    UNIQUE (booking_id, team_id)
);
CREATE INDEX match_sides_team_idx ON match_sides (team_id);

-- Optional detail behind the totals: when a goal or card happened, and whose it was.
CREATE TABLE match_events (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id BIGINT NOT NULL,
    side       VARCHAR(4) NOT NULL,
    kind       VARCHAR(6) NOT NULL CHECK (kind IN ('GOAL', 'YELLOW', 'RED')),
    minute     SMALLINT CHECK (minute >= 0),
    player     VARCHAR(80),
    CHECK (minute IS NOT NULL OR player IS NOT NULL),
    FOREIGN KEY (booking_id, side) REFERENCES match_sides(booking_id, side) ON DELETE CASCADE
);
CREATE INDEX match_events_booking_idx ON match_events (booking_id);
