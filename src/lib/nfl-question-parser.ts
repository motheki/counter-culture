/** Pure bounded question parser shared by Void and Convex. */
import { NflError, validateNflSeason } from "./nflread";
import { QUESTION_METRICS, type QuestionMetric } from "./nfl-question-catalog";
export class NflQuestionError extends NflError {
  constructor(
    code = "UNSUPPORTED_QUESTION",
    message = "Try a player name, a season leaderboard, or a comparison: ‘Derrick Henry yards after contact in 2024’ or ‘Compare Mahomes and Allen passing yards in 2024’.",
  ) {
    super(code, 400);
    this.message = message;
  }
}
export interface ParsedNflQuestion {
  metric: { key: string; label: string };
  season?: number;
  playerName: string | null;
  playerNames?: string[];
  explicitSeason?: boolean;
  career?: boolean;
  perGame?: boolean;
  seasonType?: "REG" | "POST";
  position?: string;
  team?: string;
  limit?: number;
  direction?: "asc" | "desc";
  discovery?: boolean;
  ambiguousInterceptions?: boolean;
}
const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const vocabulary = QUESTION_METRICS.flatMap((metric) =>
  metric.aliases.map((alias) => ({ metric, alias })),
).sort((a, b) => b.alias.length - a.alias.length);
const TEAMS: Record<string, string[]> = {
  ARI: ["arizona cardinals", "cardinals"],
  ATL: ["atlanta falcons", "falcons"],
  BAL: ["baltimore ravens", "ravens"],
  BUF: ["buffalo bills", "bills"],
  CAR: ["carolina panthers", "panthers"],
  CHI: ["chicago bears", "bears"],
  CIN: ["cincinnati bengals", "bengals"],
  CLE: ["cleveland browns", "browns"],
  DAL: ["dallas cowboys", "cowboys"],
  DEN: ["denver broncos", "broncos"],
  DET: ["detroit lions", "lions"],
  GB: ["green bay packers", "packers"],
  HOU: ["houston texans", "texans"],
  IND: ["indianapolis colts", "colts"],
  JAX: ["jacksonville jaguars", "jaguars"],
  KC: ["kansas city chiefs", "chiefs"],
  LAC: ["los angeles chargers", "san diego chargers", "chargers"],
  LA: ["los angeles rams", "st louis rams", "rams", "lar"],
  LV: ["las vegas raiders", "oakland raiders", "raiders"],
  MIA: ["miami dolphins", "dolphins"],
  MIN: ["minnesota vikings", "vikings"],
  NE: ["new england patriots", "patriots"],
  NO: ["new orleans saints", "saints"],
  NYG: ["new york giants", "giants"],
  NYJ: ["new york jets", "jets"],
  PHI: ["philadelphia eagles", "eagles"],
  PIT: ["pittsburgh steelers", "steelers"],
  SEA: ["seattle seahawks", "seahawks"],
  SF: ["san francisco 49ers", "49ers", "niners"],
  TB: ["tampa bay buccaneers", "buccaneers", "bucs"],
  TEN: ["tennessee titans", "titans"],
  WAS: ["washington commanders", "commanders", "washington football team", "redskins", "wsh"],
};
const POSITIONS: Record<string, string> = {
  quarterbacks: "QB",
  quarterback: "QB",
  qbs: "QB",
  qb: "QB",
  "running backs": "RB",
  "running back": "RB",
  rbs: "RB",
  rb: "RB",
  "wide receivers": "WR",
  "wide receiver": "WR",
  receivers: "WR",
  wrs: "WR",
  wr: "WR",
  "tight ends": "TE",
  "tight end": "TE",
  tes: "TE",
  te: "TE",
  kickers: "K",
  kicker: "K",
  punters: "P",
  punter: "P",
  linebackers: "LB",
  linebacker: "LB",
  cornerbacks: "CB",
  cornerback: "CB",
  safeties: "S",
  safety: "S",
};
const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const validName = (name: string) =>
  /^[a-z][a-z.'-]*(?: [a-z][a-z.'-]*){0,4}$/.test(name) &&
  !/\b(who|what|how|when|where|since|before|after|between|against|under|over|more|less|than|game|week|last|this|yards|touchdowns|select|from|players|leaders|stats|statistics|and|or|with|have|had|did|does|the|in|for)\b/.test(
    name,
  );

export function parseNflQuestion(question: string, defaultSeason?: number): ParsedNflQuestion {
  if (typeof question !== "string" || question.length > 200 || !question.trim())
    throw new NflQuestionError();
  if (defaultSeason !== undefined) validateNflSeason(defaultSeason);
  let text = normalize(question)
    .replace(/[?!]+$/, "")
    .replace(/\btds?\b/g, "touchdowns")
    .replace(/\byds?\b/g, "yards")
    .replace(/\bints?\b/g, "interceptions")
    .replace(
      /^(how many )(yards|touchdowns)( did .+? )(?:throw|pass for)(.*)$/,
      "$1passing $2$3have$4",
    )
    .replace(
      /^(how many )(yards|touchdowns)( did .+? )(?:rush for|run for)(.*)$/,
      "$1rushing $2$3have$4",
    )
    .replace(
      /^(how many )(yards|touchdowns)( did .+? )(?:catch|receive)(.*)$/,
      "$1receiving $2$3have$4",
    );
  const now = new Date();
  const currentSeason = now.getUTCFullYear() - (now.getUTCMonth() < 2 ? 1 : 0);
  text = text
    .replace(/\bthis (?:season|year)\b/g, String(currentSeason))
    .replace(/\blast (?:season|year)\b/g, String(currentSeason - 1));
  if (
    /[;<>={}]/.test(text) ||
    /--|\/\*|\b(select|drop table|delete|insert|update|union|preseason|since|between|against|home|away|week|weeks)\b/.test(
      text,
    )
  )
    throw new NflQuestionError();
  let season = defaultSeason;
  const years = text.match(/\b\d{4}\b/g) ?? [];
  if (years.length > 1)
    throw new NflQuestionError(
      "UNSUPPORTED_RANGE",
      "Choose one season, or ask for career totals. Year ranges are not supported yet.",
    );
  if (years.length) {
    season = validateNflSeason(Number(years[0]));
    text = clean(
      text.replace(
        new RegExp(`(?:(?:in|for|during|from) (?:the )?)?\\b${years[0]}\\b(?: season)?`),
        " ",
      ),
    );
  }
  const career = /\b(career|all[- ]time)\b/.test(text);
  if (career && years.length)
    throw new NflQuestionError(
      "CONFLICTING_SCOPE",
      "Choose either career totals or a single season.",
    );
  text = clean(text.replace(/\b(career|all[- ]time|regular[- ]season)\b/g, " "));
  const seasonType = /\b(playoffs?|postseason|post-season)\b/.test(text) ? "POST" : "REG";
  text = clean(text.replace(/\b(playoffs?|postseason|post-season)\b/g, " "));
  const perGame = /\bper game\b/.test(text);
  text = clean(text.replace(/\bper game\b/g, " "));
  const matched = vocabulary.find(({ alias }) => new RegExp(`\\b${escaped(alias)}\\b`).test(text));
  let metric = matched?.metric;
  const ambiguousInterceptions = matched?.alias === "interceptions" || matched?.alias === "picks";
  if (matched)
    text = clean(text.replace(new RegExp(`\\b${escaped(matched.alias)}\\b`), " @metric "));
  if (vocabulary.some(({ alias }) => new RegExp(`\\b${escaped(alias)}\\b`).test(text)))
    throw new NflQuestionError(
      "MULTIPLE_METRICS",
      "Compare players using one statistic at a time.",
    );
  let team: string | undefined;
  for (const [abbreviation, aliases] of Object.entries(TEAMS)) {
    for (const alias of [...aliases, abbreviation.toLowerCase()].sort(
      (a, b) => b.length - a.length,
    )) {
      const pattern = new RegExp(
        `\\b(?:(?:for|on|from|among) (?:the )?)?${escaped(alias)}(?: players)?\\b`,
      );
      if (pattern.test(text)) {
        if (team && team !== abbreviation)
          throw new NflQuestionError("MULTIPLE_TEAMS", "Choose one team for a leaderboard.");
        team = abbreviation;
        text = clean(text.replace(pattern, " "));
        break;
      }
    }
  }
  let position: string | undefined;
  for (const [alias, code] of Object.entries(POSITIONS)) {
    const pattern = new RegExp(`\\b(?:among |for )?${escaped(alias)}\\b`);
    if (pattern.test(text)) {
      if (position && position !== code)
        throw new NflQuestionError("MULTIPLE_POSITIONS", "Choose one position for a leaderboard.");
      position = code;
      text = clean(text.replace(pattern, " "));
    }
  }
  const limitMatch = text.match(/\btop (\d{1,3})\b/);
  const limit = limitMatch ? Number(limitMatch[1]) : 10;
  if (limit < 1 || limit > 50)
    throw new NflQuestionError("INVALID_LIMIT", "Ask for between 1 and 50 players.");
  text = text.replace(/\btop \d{1,3}\b/, "top");
  const direction = /\b(fewest|lowest|least)\b/.test(text) ? "asc" : "desc";
  if (metric?.source === "enrichment" && (career || perGame || seasonType === "POST" || team))
    throw new NflQuestionError(
      "UNSUPPORTED_STAT_SCOPE",
      "Advanced statistics are available as single regular-season observations, without team, career, or per-game aggregation.",
    );
  if (metric?.source === "derived" && perGame)
    throw new NflQuestionError(
      "UNSUPPORTED_STAT_SCOPE",
      "This statistic is already a rate. Remove ‘per game’.",
    );
  if (career && team)
    throw new NflQuestionError(
      "UNSUPPORTED_STAT_SCOPE",
      "Choose a season for team-specific statistics.",
    );
  text = clean(
    text.replace(
      /^(?:please )?(?:can you |could you )?(?:show me |show |tell me |give me |find |search for |look up )/,
      "",
    ),
  );
  text = clean(
    text.replace(/^what (?:are|were|is|was) (?:the )?/, "").replace(/^how (?:many|much) /, ""),
  );
  const leaderPattern =
    /^(?:(?:who (?:had|has)(?: the)? (?:most|fewest|least|highest|lowest)|who led(?: the nfl)? in|(?:the )?(?:top|most|fewest|least|highest|lowest)|(?:the )?leaders? (?:in|for)) )?@metric(?: leaders?| leaderboard| rankings?)?$/;
  if (ambiguousInterceptions && position === "QB")
    metric = QUESTION_METRICS.find((item) => item.key === "interceptions");
  const common: ParsedNflQuestion = {
    metric: metric
      ? { key: metric.key, label: metric.label }
      : { key: "profile", label: "Player profiles" },
    season,
    playerName: null,
    ...(years.length ? { explicitSeason: true } : {}),
    ...(career ? { career: true } : {}),
    ...(perGame ? { perGame: true } : {}),
    ...(seasonType === "POST" ? { seasonType } : {}),
    ...(team ? { team } : {}),
    ...(position ? { position } : {}),
    ...(limit !== 10 ? { limit } : {}),
    ...(direction !== "desc" ? { direction } : {}),
    ...(ambiguousInterceptions ? { ambiguousInterceptions: true } : {}),
  };
  if (metric && leaderPattern.test(text)) return common;
  text = clean(
    text
      .replace(/^compare /, "")
      .replace(/^(?:@metric (?:did|does) )(.+?) (?:have|record|gain|throw|get|score)$/, "$1")
      .replace(/^@metric (?:for|by|of) /, "")
      .replace(/(?:'s|')? @metric$/, "")
      .replace(/^@metric /, "")
      .replace(/ (?:in|for) @metric$/, ""),
  );
  if (!metric) {
    if (career || perGame || seasonType === "POST") throw new NflQuestionError();
    text = clean(
      text
        .replace(/(?:'s)? (?:stats|statistics|profile)$/, "")
        .replace(/^(?:stats|statistics|profile) (?:for|of) /, ""),
    );
    if (text === "players" || text === "roster" || (!text && (position || team))) text = "";
    if (text && !validName(text)) throw new NflQuestionError();
    if (!text && !position && !team) throw new NflQuestionError();
    return { ...common, playerName: text || null, discovery: true };
  }
  const names = text
    .split(/\s+(?:and|vs\.?|versus)\s+/)
    .map((name) => name.trim().replace(/'s$/, ""));
  if (!names.length || names.length > 3 || names.some((name) => !validName(name)))
    throw new NflQuestionError();
  return {
    ...common,
    playerName: names[0],
    ...(names.length > 1 ? { playerNames: names } : {}),
  };
}

export function metricFor(parsed: ParsedNflQuestion): QuestionMetric {
  const metric = QUESTION_METRICS.find((value) => value.key === parsed.metric.key);
  if (!metric) throw new NflQuestionError();
  return metric;
}
