import type { Pool } from "pg";
import { demoPassword } from "../demo";

export const NETWORKS = ["MTN_MOMO", "AIRTEL_MONEY"] as const;
export type Network = (typeof NETWORKS)[number];

export type FinalResult =
  | { status: "FAILED" }
  | { status: "SUCCESSFUL"; amountUgx: number; transactionId: string; raw: unknown };
export type PaymentResult = { status: "PENDING" } | FinalResult;

/** What a payment company has to offer. Everything else is the same for all of them. */
export type PaymentProvider = {
  name: string;
  /** Asks the payer to approve. Returns a page to send them to, or null if the prompt goes to their phone. */
  start(payment: { reference: string; amountUgx: number; phone: string; network: Network }): Promise<string | null>;
  /** Asks the company what happened. The only thing trusted to say that money arrived. */
  check(reference: string): Promise<PaymentResult>;
};

/** Moves no money: the payer approves or declines on a test page. */
export function simulator(pool: Pool): PaymentProvider {
  return {
    name: "SIMULATOR",
    async start({ reference, amountUgx }) {
      await pool.query("INSERT INTO simulated_payments (reference_id, amount_ugx) VALUES ($1, $2)", [reference, amountUgx]);
      return `/pay/test/${reference}`;
    },
    async check(reference) {
      const { rows } = await pool.query<{ status: "PENDING" | "SUCCESSFUL" | "FAILED"; amountUgx: number }>(
        `SELECT status, amount_ugx AS "amountUgx" FROM simulated_payments WHERE reference_id = $1`,
        [reference],
      );
      const status = rows[0]?.status ?? "PENDING";
      if (status !== "SUCCESSFUL") return { status };
      return { status: "SUCCESSFUL", amountUgx: rows[0].amountUgx, transactionId: reference, raw: { simulated: true } };
    },
  };
}

/** Null means online payment is off, and players pay at the turf. */
export function getProvider(pool: Pool): PaymentProvider | null {
  const name = process.env.PAYMENT_PROVIDER || (demoPassword() ? "simulator" : null);
  if (!name) return null;
  if (name === "simulator") return simulator(pool);
  throw new Error(`Unknown PAYMENT_PROVIDER "${name}"`);
}
