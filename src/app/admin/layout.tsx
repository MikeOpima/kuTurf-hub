import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { SiteBar } from "@/components/site-bar";
import { signOutAction } from "../sign-in/actions";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <SiteBar home="/admin">
        <Link href="/account/password" className="label flex min-h-11 items-center px-2 hover:text-turf">Password</Link>
        <ActionForm action={signOutAction} submit="Sign out" tone="quiet" />
      </SiteBar>
      <div className="mx-auto w-full max-w-6xl px-4 py-8">{children}</div>
    </>
  );
}
