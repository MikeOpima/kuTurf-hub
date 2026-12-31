-- Up Migration

-- Refunds get their own table, because part of a payment can be owed back.
ALTER TABLE payments DROP CONSTRAINT payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
    CHECK (status IN ('PENDING', 'SUCCESSFUL', 'FAILED', 'VOID')); -- VOID: cash recorded by mistake
CREATE INDEX payments_pending_idx ON payments (created_at) WHERE status = 'PENDING';

CREATE TABLE refunds (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id BIGINT NOT NULL REFERENCES bookings(id),
    amount_ugx INTEGER NOT NULL CHECK (amount_ugx > 0),
    -- Who has the money: KuTurf Hub for Mobile Money, the turf for cash.
    owed_by    VARCHAR(10) NOT NULL CHECK (owed_by IN ('PLATFORM', 'TURF')),
    reason     VARCHAR(20) NOT NULL
               CHECK (reason IN ('CANCELLED', 'SLOT_TAKEN', 'OVERPAID', 'WRONG_AMOUNT')),
    status     VARCHAR(5) NOT NULL DEFAULT 'DUE' CHECK (status IN ('DUE', 'PAID')),
    reference  VARCHAR(120),
    paid_by    BIGINT REFERENCES users(id),
    paid_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((status = 'PAID') = (paid_at IS NOT NULL AND paid_by IS NOT NULL))
);
CREATE INDEX refunds_booking_idx ON refunds (booking_id);

-- Money KuTurf Hub has passed on to a turf.
CREATE TABLE payouts (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    turf_id    BIGINT NOT NULL REFERENCES turfs(id),
    amount_ugx INTEGER NOT NULL CHECK (amount_ugx > 0),
    reference  VARCHAR(120) NOT NULL,
    paid_by    BIGINT NOT NULL REFERENCES users(id),
    paid_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX payouts_turf_idx ON payouts (turf_id);

-- Stands in for a payment company while there is no real account.
CREATE TABLE simulated_payments (
    reference_id UUID PRIMARY KEY,
    amount_ugx   INTEGER NOT NULL,
    status       VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SUCCESSFUL', 'FAILED'))
);

-- Down Migration

DROP TABLE simulated_payments, payouts, refunds;
DROP INDEX payments_pending_idx;
ALTER TABLE payments DROP CONSTRAINT payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
    CHECK (status IN ('PENDING', 'SUCCESSFUL', 'FAILED', 'REFUND_DUE', 'REFUNDED'));
