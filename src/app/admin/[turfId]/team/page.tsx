import { ActionForm } from "@/components/action-form";
import { listMembers } from "@/lib/admin/turfs";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { addMemberAction, removeMemberAction } from "../actions";

export default async function TeamPage({ params }: PageProps<"/admin/[turfId]/team">) {
  const { user, turf } = await requireTurf((await params).turfId, "ADMIN");
  const members = await listMembers(getPool(), turf.id);
  return (
    <main className="grid items-start gap-5 md:grid-cols-2">
      <section>
        <h1 className="mb-3 text-lg font-semibold">Team</h1>
        <ul className="flex flex-col gap-3">
          {members.map((member) => (
            <li key={member.userId} className="card">
              <p className="font-medium">{member.fullName}{member.userId === user.id && " (you)"}</p>
              <p className="text-sm text-muted">{member.role === "ADMIN" ? "Admin" : "Staff"}, +{member.phone}</p>
              <details className="text-sm">
                <summary>Remove</summary>
                <ActionForm action={removeMemberAction} submit={`Yes, remove ${member.fullName}`} tone="danger">
                  <input type="hidden" name="turfId" value={turf.id} />
                  <input type="hidden" name="userId" value={member.userId} />
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">Add someone</h2>
        <ActionForm action={addMemberAction} submit="Add to team" clearOnSuccess>
          <input type="hidden" name="turfId" value={turf.id} />
          <label className="field">Full name<input name="fullName" maxLength={120} required /></label>
          <label className="field">Phone number<input name="phone" type="tel" placeholder="0772 123456" required /></label>
          <label className="field">
            Role
            <select name="role">
              <option value="STAFF">Staff: walk-ins, check-ins and maintenance</option>
              <option value="ADMIN">Admin: everything, including prices and team</option>
            </select>
          </label>
          <label className="field">
            Temporary password, at least 8 characters
            <input name="temporaryPassword" autoComplete="off" minLength={8} required />
          </label>
        </ActionForm>
      </section>
    </main>
  );
}
