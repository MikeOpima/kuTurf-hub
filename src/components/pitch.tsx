import type { ReactNode } from "react";

// A pitch seen from the side of the stand. u runs from the left goal to the right one and
// v from the far touchline to the near one, both 0 to 1.
const [WIDTH, FAR, NEAR, TOP, DEPTH] = [740, 0.76, 1, 48, 190];

function project(u: number, v: number): [number, number] {
  const scale = 1 / ((1 - v) / FAR + v / NEAR);
  return [400 + (u - 0.5) * WIDTH * scale, TOP + ((scale - FAR) / (NEAR - FAR)) * DEPTH];
}
const path = (points: [number, number][]) => points.map(([u, v]) => project(u, v).map((n) => n.toFixed(1)).join(",")).join(" ");
const box = (u1: number, v1: number, u2: number, v2: number) => path([[u1, v1], [u2, v1], [u2, v2], [u1, v2]]);
const oval = (u: number, v: number, ru: number, rv: number) =>
  path(Array.from({ length: 48 }, (_, i) => [u + ru * Math.cos((i * Math.PI) / 24), v + rv * Math.sin((i * Math.PI) / 24)]));

const STRIPES = 12;
/** Where goal markers stand, for a goal on the left. The right side mirrors them. */
const SPOTS = [[0.16, 0.7], [0.18, 0.22], [0.31, 0.46], [0.3, 0.86], [0.34, 0.12], [0.44, 0.7], [0.45, 0.28], [0.08, 0.92]] as const;

/** Home goals go in on the left, away goals on the right. */
export function Pitch({ home, away, label }: { home: number; away: number; label: string }) {
  return (
    <svg viewBox="0 0 800 285" role="img" aria-label={label} className="w-full">
      <defs>
        <linearGradient id="pitch-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.12" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <ellipse cx="400" cy="262" rx="370" ry="16" fill="#000" opacity="0.35" />
      <path d={`M30 238h740l-6 18H36z`} fill="#5a4330" />
      <path d="M30 238h740l-2 7H32z" fill="#2f6f22" />
      {Array.from({ length: STRIPES }, (_, i) => (
        <polygon key={i} points={box(i / STRIPES, 0, (i + 1) / STRIPES, 1)} fill={i % 2 ? "#4d9f35" : "#459230"} />
      ))}
      <polygon points={box(0, 0, 1, 1)} fill="url(#pitch-light)" />
      <g fill="none" stroke="#e9f7e2" strokeOpacity="0.8" strokeWidth="2" strokeLinejoin="round">
        <polygon points={box(0.04, 0.05, 0.96, 0.95)} />
        <polyline points={path([[0.5, 0.05], [0.5, 0.95]])} />
        <polygon points={oval(0.5, 0.5, 0.085, 0.15)} />
        <polygon points={box(0.04, 0.22, 0.18, 0.78)} />
        <polygon points={box(0.82, 0.22, 0.96, 0.78)} />
        <polygon points={box(0.04, 0.36, 0.09, 0.64)} />
        <polygon points={box(0.91, 0.36, 0.96, 0.64)} />
      </g>
      <Goal u={0.04} out={-14} />
      <Goal u={0.96} out={14} />
      <Markers goals={home} side="left" />
      <Markers goals={away} side="right" />
    </svg>
  );
}

function Goal({ u, out }: { u: number; out: number }) {
  const [farX, farY] = project(u, 0.4);
  const [nearX, nearY] = project(u, 0.6);
  const height = 40;
  return (
    <g fill="none" stroke="#fff" strokeLinejoin="round">
      <path d={`M${farX} ${farY - height}l${out} ${height}L${nearX + out} ${nearY}L${nearX} ${nearY - height}`} fill="#fff" fillOpacity="0.18" strokeOpacity="0.5" />
      <path d={`M${farX} ${farY}v${-height}L${nearX} ${nearY - height}v${height}`} strokeWidth="4" />
    </g>
  );
}

function Markers({ goals, side }: { goals: number; side: "left" | "right" }) {
  const left = side === "left";
  const colour = left ? "#fff" : "#0b0d0d";
  const [goalX, goalY] = project(left ? 0.04 : 0.96, 0.5);
  const markers: ReactNode[] = SPOTS.slice(0, goals).map(([u, v], i) => {
    const [x, y] = project(left ? u : 1 - u, v);
    const last = i === SPOTS.length - 1 && goals > SPOTS.length;
    return (
      <g key={i}>
        <path d={`M${goalX} ${goalY}L${x} ${y}`} stroke={colour} strokeWidth="2" strokeOpacity="0.75" />
        <g transform={`translate(${x} ${y}) scale(${left ? 1 : -1} 1)`} stroke={colour} strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle r="3.5" fill={colour} stroke="none" />
          <path d="M21-19 14-10 5-3M21-19l5 10 2 9" strokeWidth="5" />
          <path d="M20-31 21-19" strokeWidth="9" />
          <path d="m19-32-9 5M21-32l9 6" strokeWidth="3.5" />
          <circle cx="19" cy="-41" r="4.5" fill={colour} stroke="none" />
        </g>
        <g transform={`translate(${x + (left ? 19 : -19)} ${y - 57})`}>
          <circle r="10" fill={colour} stroke={left ? "#0b0d0d" : "#fff"} strokeWidth="1.5" />
          <text textAnchor="middle" y="4" fontSize={last ? 9 : 12} fontWeight="700" fill={left ? "#0b0d0d" : "#fff"}>{last ? `+${goals - i}` : i + 1}</text>
        </g>
      </g>
    );
  });
  // Nearer players overlap the ones behind them.
  return <>{markers.map((marker, i) => ({ marker, v: SPOTS[i][1] })).sort((a, b) => a.v - b.v).map(({ marker }) => marker)}</>;
}
