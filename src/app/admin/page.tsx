import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { listTurfs } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { createTurfAction, resetPasswordAction } from "./actions";

export const metadata: Metadata = { title: "Your turfs | KuTurf Hub" };

export default async function TurfsPage() {
  const user = await requireUser();
  const turfs = await listTurfs(getPool(), user);
  // Players have nothing to manage, so they belong on their bookings.
  if (!turfs.length && !user.isPlatformAdmin) redirect("/bookings");
  return (
    <main className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{user.isPlatformAdmin ? "All turfs" : "Your turfs"}</h1>
      {turfs.length === 0 ? (
        <p>No turfs yet. Add the first one below.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {turfs.map((turf) => (
            <li key={turf.id}>
              <Link href={`/admin/${turf.id}`} className="card block hover:border-turf">
                <span className="block font-medium">{turf.name}</span>
                <span className="text-sm text-muted">{turf.location}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {user.isPlatformAdmin && <p><Link href="/admin/money" className="link">Money owed to turfs and players</Link></p>}
      {user.isPlatformAdmin && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          <section className="card">
            <h2 className="mb-3 text-lg font-semibold">Add a turf</h2>
            <ActionForm action={createTurfAction} submit="Add turf" clearOnSuccess>
              <label className="field">Turf name<input name="name" maxLength={120} required /></label>
              <label className="field">Location<input name="location" maxLength={150} required /></label>
              <label className="field">Admin&apos;s full name<input name="adminName" maxLength={120} required /></label>
              <label className="field">Admin&apos;s phone number<input name="adminPhone" type="tel" placeholder="0772 123456" required /></label>
              <label className="field">
                Temporary password, at least 8 characters
                <input name="temporaryPassword" autoComplete="off" minLength={8} required />
              </label>
            </ActionForm>
          </section>
          <section className="card">
            <h2 className="mb-3 text-lg font-semibold">Reset someone&apos;s password</h2>
            <ActionForm action={resetPasswordAction} submit="Reset password" tone="quiet" clearOnSuccess>
              <label className="field">Their phone number<input name="phone" type="tel" placeholder="0772 123456" required /></label>
              <label className="field">
                Temporary password, at least 8 characters
                <input name="temporaryPassword" autoComplete="off" minLength={8} required />
              </label>
            </ActionForm>
          </section>
        </div>
      )}
    </main>
  );
}
