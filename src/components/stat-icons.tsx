import type { Stat } from "@/lib/stats/results";

export const STAT_LABELS: Record<Stat, string> = {
  goals: "Goals", yellows: "Yellow", reds: "Red", corners: "Corners", penalties: "Penalties", subs: "Subs",
};

const CARDS = "M9 5.5 17 3.5a1 1 0 0 1 1.2.7l2.6 10a1 1 0 0 1-.7 1.2L14 17";

/** Football match symbols, drawn on a 24 by 24 grid in the current text colour. */
export function StatIcon({ stat, className = "size-6" }: { stat: Stat; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {stat === "goals" && (
        <>
          <circle cx="12" cy="12" r="9" fill="#fff" stroke="none" />
          <g fill="#0b0d0d" stroke="#0b0d0d" strokeWidth="1">
            <path d="m12 8.3 3.5 2.6-1.3 4.1H9.8l-1.3-4.1z" />
            <path d="M12 8.3V4.5M15.5 10.9l3.6-1.2M14.2 15l2.2 3.1M9.8 15l-2.2 3.1M8.5 10.9 4.9 9.7" />
            <path d="m10 3.3 2 1.5 2-1.5zM20.7 9.9l-1.7-.3.2 2.8zM16 20l.3-2.2-2.5 1.3zM8 20l-.3-2.2 2.5 1.3zM3.3 9.9l1.7-.3-.2 2.8z" />
          </g>
        </>
      )}
      {(stat === "yellows" || stat === "reds") && (
        <g fill={stat === "yellows" ? "#ffd83d" : "#ff5a47"} stroke="#0b0d0d" strokeWidth="1">
          <path d={CARDS} />
          <rect x="4.5" y="6.5" width="9.5" height="14" rx="1.2" transform="rotate(-12 9.25 13.5)" />
        </g>
      )}
      {stat === "corners" && <><path d="M7 21V3.5" /><path d="M7 4l11 4-11 4.5z" fill="currentColor" /></>}
      {stat === "penalties" && <><path d="M3 18V5h18v13" /><circle cx="12" cy="17" r="3" fill="currentColor" stroke="none" /><path d="M12 11V8" /></>}
      {stat === "subs" && <><path d="M8 20V5M4 9l4-4 4 4" /><path d="M16 4v15M12 15l4 4 4-4" /></>}
    </svg>
  );
}
