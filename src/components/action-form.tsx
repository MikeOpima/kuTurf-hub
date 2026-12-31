"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { Arrow } from "./icons";

export type ActionState = {
  error?: string;
  message?: string;
  /**
   * Opens this page with a full reload. Use it whenever who is signed in
   * changes: Next.js keeps visited pages alive in the background, so a normal
   * redirect can bring back an old "please sign in" or another person's data.
   */
  goTo?: string;
};
export type FormAction = (previous: ActionState, form: FormData) => Promise<ActionState>;

type Props = {
  action: FormAction;
  submit: string;
  tone?: "main" | "quiet" | "danger";
  /** Empties the fields after success. For "add" forms, not "edit" forms. */
  clearOnSuccess?: boolean;
  className?: string;
  children?: ReactNode;
};

const TONES = { main: "", quiet: "button-quiet", danger: "button-danger" };

export function ActionForm({ action, submit, tone = "main", clearOnSuccess, className, children }: Props) {
  const [state, dispatch, pending] = useActionState(action, {});
  const busy = pending || Boolean(state.goTo);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.goTo) window.location.assign(state.goTo);
    else if (clearOnSuccess && state.message) form.current?.reset();
  }, [clearOnSuccess, state]);

  return (
    <form
      ref={form}
      action={dispatch}
      // React empties a form after its action, even on an error. Sending it
      // ourselves keeps what the person typed.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => dispatch(data));
      }}
      className={className ?? "flex flex-col gap-3"}
    >
      {children}
      <button type="submit" disabled={busy} className={`button ${TONES[tone]}`}>
        {busy ? "Please wait…" : submit}
        {tone === "main" && !busy && <Arrow />}
      </button>
      <p role="status" className={`text-sm empty:hidden ${state.error ? "text-danger" : "text-turf"}`}>
        {state.error ?? state.message}
      </p>
    </form>
  );
}
