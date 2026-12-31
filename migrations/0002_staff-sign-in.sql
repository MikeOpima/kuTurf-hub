-- Up Migration

-- Set when someone else chose the password, so its owner must replace it.
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

-- Only a hash of the cookie's token is kept, so a leaked table can't sign anyone in.
CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE failed_sign_ins (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone_msisdn VARCHAR(12) NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX failed_sign_ins_phone_idx ON failed_sign_ins (phone_msisdn, attempted_at);

ALTER TABLE bookings
    ADD COLUMN cancelled_at TIMESTAMPTZ,
    ADD COLUMN cancelled_by BIGINT REFERENCES users(id);

-- Down Migration

ALTER TABLE bookings DROP COLUMN cancelled_at, DROP COLUMN cancelled_by;
DROP TABLE failed_sign_ins, sessions;
ALTER TABLE users DROP COLUMN must_change_password;
