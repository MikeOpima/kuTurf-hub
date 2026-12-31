import { TurfNav } from "@/components/turf-nav";
import { requireTurf } from "@/lib/auth/session";

export default async function TurfLayout({ children, params }: LayoutProps<"/admin/[turfId]">) {
  const { turf } = await requireTurf((await params).turfId);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xl font-semibold">{turf.name}</p>
        <TurfNav turfId={turf.id} isAdmin={turf.role === "ADMIN"} />
      </div>
      {children}
    </div>
  );
}
