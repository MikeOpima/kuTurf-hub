import "server-only";
import { refresh } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { UserError } from "./errors";

/** Runs a form action, showing UserError messages and reloading the page's data on success. */
export async function runAction(work: () => Promise<string>): Promise<ActionState> {
  try {
    const message = await work();
    refresh();
    return { message };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}
