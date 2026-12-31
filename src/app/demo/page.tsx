import { redirect } from "next/navigation";

/** The sign-in page lists the demo accounts. This keeps the address people were first given. */
export default function DemoPage() {
  redirect("/sign-in");
}
