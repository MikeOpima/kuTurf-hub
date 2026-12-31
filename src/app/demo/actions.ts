"use server";

import { notFound } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { getPool } from "@/lib/db";
import { demoPassword, setUpDemo } from "@/lib/demo";
import { runAction } from "@/lib/run-action";

export async function setUpDemoAction(): Promise<ActionState> {
  const password = demoPassword();
  if (!password) notFound();
  return runAction(async () => {
    await setUpDemo(getPool(), password);
    return "The demo is ready.";
  });
}
