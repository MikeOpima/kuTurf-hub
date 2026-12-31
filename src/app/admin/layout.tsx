import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { signOutAction } from "../sign-in/actions";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-1">
          <Link href="/admin" className="font-semibold text-turf">KuTurf Hub</Link>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/account/password" className="py-3">Password</Link>
            <ActionForm action={signOutAction} submit="Sign out" tone="quiet" />
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 py-5">{children}</div>
    </>
  );
}
