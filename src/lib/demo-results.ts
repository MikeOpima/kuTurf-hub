import type { MatchEvent, Result, Side } from "./stats/results";

/** The made-up regular team in the demo. */
export const DEMO_TEAM = "Nile Rovers";

const side = (team: string, goals: number, [yellows, reds, corners, penalties, subs]: number[]): Side => ({ team, goals, yellows, reds, corners, penalties, subs });
const on = (side: MatchEvent["side"], kind: MatchEvent["kind"]) => (minute: number, player: string): MatchEvent => ({ side, kind, minute, player });
const [homeGoal, awayGoal] = [on("HOME", "GOAL"), on("AWAY", "GOAL")];
const [homeYellow, awayYellow, awayRed] = [on("HOME", "YELLOW"), on("AWAY", "YELLOW"), on("AWAY", "RED")];

type DemoMatch = { daysAgo: number; teams: [string, string]; result: Result | null };
const played = (daysAgo: number, home: Side, away: Side, events: MatchEvent[]): DemoMatch => ({ daysAgo, teams: [home.team, away.team], result: { home, away, events } });

export const demoResults: DemoMatch[] = [
  played(37, side(DEMO_TEAM, 1, [1, 0, 3, 0, 2]), side("Hill Stars", 2, [0, 0, 5, 1, 3]), [homeGoal(33, "Okello"), awayGoal(12, "Kato"), awayGoal(48, "Ssali"), homeYellow(40, "Mugisha")]),
  played(30, side("Lakeside Eleven", 1, [2, 0, 2, 0, 1]), side(DEMO_TEAM, 1, [0, 0, 4, 0, 2]), [homeGoal(25, "Waiswa"), awayGoal(51, "Achan"), homeYellow(19, "Opio")]),
  played(23, side(DEMO_TEAM, 4, [0, 0, 6, 1, 3]), side("Market Boys", 0, [1, 0, 1, 0, 2]), [homeGoal(6, "Okello"), homeGoal(18, "Mugisha"), homeGoal(37, "Okello"), homeGoal(55, "Achan"), awayYellow(29, "Byaruhanga")]),
  played(16, side("Hill Stars", 0, [1, 0, 4, 0, 3]), side(DEMO_TEAM, 1, [1, 0, 3, 0, 1]), [awayGoal(42, "Mugisha"), homeYellow(50, "Kato"), awayYellow(53, "Tendo")]),
  played(9, side(DEMO_TEAM, 2, [1, 0, 5, 0, 2]), side("Lakeside Eleven", 2, [1, 0, 4, 1, 2]), [homeGoal(9, "Achan"), homeGoal(44, "Tendo"), awayGoal(21, "Waiswa"), awayGoal(58, "Opio"), homeYellow(31, "Okello"), awayYellow(36, "Waiswa")]),
  played(2, side(DEMO_TEAM, 3, [1, 0, 7, 1, 3]), side("Hill Stars", 2, [1, 1, 4, 0, 2]), [homeGoal(8, "Okello"), homeGoal(27, "Achan"), homeGoal(52, "Okello"), awayGoal(15, "Kato"), awayGoal(39, "Ssali"), homeYellow(34, "Tendo"), awayYellow(30, "Ssali"), awayRed(47, "Kato")]),
  { daysAgo: 1, teams: [DEMO_TEAM, "Market Boys"], result: null },
];
