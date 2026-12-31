import Link from "next/link";
import { EntryPanel } from "@/components/entry-panel";

export default function NotFound() {
  return (
    <EntryPanel>
      <h1 className="title">Page not found</h1>
      <p>It doesn&apos;t exist, or your account can&apos;t open it.</p>
      <Link href="/" className="button">Find a pitch</Link>
    </EntryPanel>
  );
}
