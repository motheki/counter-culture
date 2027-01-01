import { describe, expect, test } from "vite-plus/test";
import {
  chapterItems,
  chartItems,
  deal,
  dealer,
  draw,
  gameItems,
  playerItems,
  shortName,
  teamItems,
  type LeaderInput,
  type OrbitItem,
} from "../../src/components/hero/deck";
import {
  BALL_HALF_LENGTH,
  ORBIT_SEATS,
  ballRadius,
  chapterOf,
  lapsBehind,
  layoutIn,
  orbitPose,
  scrollProgress,
  stripesFor,
} from "../../src/components/hero/orbit";

describe("football outline", () => {
  test("is widest at the middle, closed at the tips and the same both ways", () => {
    expect(ballRadius(0)).toBeCloseTo(1, 6);
    expect(ballRadius(BALL_HALF_LENGTH)).toBe(0);
    expect(ballRadius(-BALL_HALF_LENGTH)).toBe(0);
    expect(ballRadius(2)).toBe(0);
    for (let y = 0; y < BALL_HALF_LENGTH; y += 0.1) {
      expect(ballRadius(-y)).toBeCloseTo(ballRadius(y), 9);
      expect(ballRadius(y + 0.05)).toBeLessThan(ballRadius(y));
    }
  });
});

describe("ring", () => {
  const ring = { rx: 300, ry: 30, incline: 0.3, roll: 0, drop: 20, perspective: 2000 };
  const seat = { reach: 1, lift: 0, bob: [1, 0] as [number, number] };
  test("a card in front is nearer, larger and lower than the same card behind", () => {
    const front = orbitPose(seat, Math.PI / 2, ring);
    const back = orbitPose(seat, Math.PI * 1.5, ring);
    expect(front.z).toBeGreaterThan(0);
    expect(back.z).toBeLessThan(0);
    expect(front.scale).toBeGreaterThan(1);
    expect(back.scale).toBeLessThan(1);
    expect(front.y).toBeGreaterThan(ring.drop);
    expect(back.y).toBeLessThan(ring.drop);
    expect(front.x).toBeCloseTo(0, 6);
  });
  test("a card beside the ball is at the ball's depth, a ring's width away", () => {
    const right = orbitPose(seat, 0, ring);
    expect(right.x).toBeCloseTo(300, 6);
    expect(right.z).toBeCloseTo(0, 6);
    expect(right.scale).toBeCloseTo(1, 6);
  });
  test("a lap is counted each time a seat rounds the far point, in either direction", () => {
    const far = Math.PI * 1.5;
    expect(lapsBehind(far + 0.01) - lapsBehind(far - 0.01)).toBe(1);
    expect(lapsBehind(far + Math.PI * 2 + 0.01) - lapsBehind(far + 0.01)).toBe(1);
    expect(lapsBehind(far + 3)).toBe(lapsBehind(far + 0.01));
  });
  test("neighbouring seats sit on opposite sides of the ball's height", () => {
    for (let index = 1; index < ORBIT_SEATS.length; index++)
      expect(Math.sign(ORBIT_SEATS[index].lift)).toBe(-Math.sign(ORBIT_SEATS[index - 1].lift));
  });
});

describe("layout in a slot", () => {
  for (const [name, slot] of [
    ["wide", { left: 80, top: 130, width: 1260, height: 520 }],
    ["column", { left: 820, top: 24, width: 600, height: 770 }],
    ["phone", { left: 16, top: 96, width: 358, height: 360 }],
  ] as const)
    test(`${name}: the ball and its ring stay inside, and the far side passes behind the ball`, () => {
      const layout = layoutIn(slot);
      const ring = { ...layout, roll: 0, perspective: layout.rx * 4 + 900 };
      expect(layout.length).toBeLessThanOrEqual(slot.width * 0.44 + 1e-9);
      expect(layout.x).toBe(slot.left + slot.width / 2);
      // The top of the ball, and the foot of the lowest card in front, are within the slot.
      expect(layout.y - 0.45 * layout.length).toBeGreaterThanOrEqual(slot.top);
      for (const seat of ORBIT_SEATS) {
        const front = orbitPose(seat, Math.PI / 2, ring);
        const back = orbitPose(seat, Math.PI * 1.5, ring);
        expect(layout.y + front.y + 46 * layout.cardScale * front.scale).toBeLessThanOrEqual(
          slot.top + slot.height,
        );
        // Behind: over the ball, which hides it. In front: its centre is below the ball.
        expect(Math.abs(back.y)).toBeLessThan(0.4 * layout.length);
        expect(front.y).toBeGreaterThan(0.33 * layout.length);
      }
    });
});

describe("chapters", () => {
  test("the page opens on both leagues, then the NFL, then college", () => {
    expect(chapterOf({ nfl: 0, college: 0 })).toBe("all");
    expect(chapterOf({ nfl: 0.6, college: 0 })).toBe("nfl");
    expect(chapterOf({ nfl: 1, college: 0.6 })).toBe("college");
  });
  test("only the professional ball is plain", () => {
    expect(stripesFor("all")).toBe(1);
    expect(stripesFor("nfl")).toBe(0);
    expect(stripesFor("college")).toBe(1);
  });
  test("a pinned stage follows the league panels as they arrive", () => {
    const at = (scrollY: number) =>
      scrollProgress({
        pinned: true,
        stageTop: 60,
        stageHeight: 800,
        nflTop: 700 - scrollY,
        collegeTop: 1300 - scrollY,
        scrollY,
      });
    expect(at(0)).toEqual({ nfl: 0, college: 0 });
    // The NFL panel a third of the way up the stage: the ball has arrived beside it.
    expect(at(400).nfl).toBe(1);
    expect(at(200).nfl).toBeCloseTo(0.5, 6);
    expect(at(400).college).toBe(0);
    // The college panel has climbed from the foot of the stage to two fifths of the way down.
    expect(at(760).college).toBeCloseTo(0.5, 6);
    expect(at(920).college).toBe(1);
  });
  test("a stage that scrolls away changes chapter as it leaves", () => {
    const at = (scrollY: number) =>
      scrollProgress({
        pinned: false,
        stageTop: 70 - scrollY,
        stageHeight: 400,
        nflTop: 480 - scrollY,
        collegeTop: 1200 - scrollY,
        scrollY,
      });
    expect(chapterOf(at(0))).toBe("all");
    expect(chapterOf(at(120))).toBe("nfl");
    expect(chapterOf(at(260))).toBe("college");
  });
  test("without the panels the stage keeps its opening", () => {
    const progress = scrollProgress({
      pinned: true,
      stageTop: 60,
      stageHeight: 800,
      nflTop: null,
      collegeTop: null,
      scrollY: 900,
    });
    expect(progress).toEqual({ nfl: 0, college: 0 });
  });
});

describe("cards", () => {
  const row = (playerId: string, name: string, value: number, teamId: string | null = "t1") => ({
    playerId,
    name,
    position: "QB",
    team: "SYN",
    teamId,
    value,
  });
  const input: LeaderInput = {
    league: "nfl",
    categories: [
      {
        key: "passingYards",
        label: "Passing yards",
        format: "int",
        rows: [row("p1", "Synthetic One", 4000), row("p2", "Ana Maria St. Two", 3000)],
      },
      { key: "sacks", label: "Sacks", format: "dec1", rows: [row("p3", "Mononym", 11.5, null)] },
      { key: "empty", label: "Empty", format: "int", rows: [] },
    ],
    playerHref: (id) => `/nfl/players/${id}`,
    leadersHref: "/nfl/leaders",
    logo: (teamId) => (teamId ? `https://a.espncdn.com/i/teamlogos/nfl/500/${teamId}.png` : null),
  };
  test("each statistic gives its best player without a card yet, then a second, nobody twice", () => {
    const boards: LeaderInput = {
      ...input,
      categories: [
        {
          key: "passingYards",
          label: "Passing yards",
          format: "int",
          rows: [row("p1", "Synthetic One", 4000), row("p2", "Synthetic Two", 3000)],
        },
        {
          key: "passingTds",
          label: "Passing touchdowns",
          format: "int",
          rows: [
            row("p1", "Synthetic One", 30),
            row("p4", "Synthetic Four", 28),
            row("p2", "Synthetic Two", 20),
          ],
        },
        { key: "empty", label: "Empty", format: "int", rows: [] },
      ],
    };
    const items = playerItems(boards);
    expect(items.map((item) => item.key)).toEqual([
      "nfl:player:p1",
      "nfl:player:p4",
      "nfl:player:p2",
    ]);
    // The leader of both boards has one card; the second board's goes to its runner-up.
    expect(items[1]).toMatchObject({ stat: "Passing touchdowns", value: "28" });
    expect(items[2]).toMatchObject({ stat: "Passing yards", value: "3,000" });
  });
  test("a player card uses the team logo when one is available", () => {
    const [first, second] = playerItems(input);
    expect(first).toMatchObject({
      kind: "player",
      href: "/nfl/players/p1",
      image: expect.stringContaining("/teamlogos/nfl/500/t1.png"),
      detail: "QB · SYN",
      stat: "Passing yards",
      value: "4,000",
    });
    expect(second).toMatchObject({ image: null, value: "11.5" });
  });
  test("a chart's bars are shares of its leader, named by surname", () => {
    const charts = chartItems(input);
    expect(charts.map((item) => item.key)).toEqual(["nfl:chart:passingYards", "nfl:chart:sacks"]);
    expect(charts[0]).toMatchObject({
      href: "/nfl/leaders",
      title: "Passing yards",
      bars: [
        { name: "One", value: "4,000", share: 1 },
        { name: "Maria St. Two", value: "3,000", share: 0.75 },
      ],
    });
    expect(shortName("Mononym")).toBe("Mononym");
    expect(shortName("  Amon-Ra St. Brown ")).toBe("St. Brown");
  });
  test("a result card needs a score on both sides, and marks the winner", () => {
    const team = (name: string, score: number | null, rank?: number) => ({
      name,
      image: null,
      score,
      rank,
    });
    const items = gameItems({
      league: "college",
      caption: "Week 14 · Final",
      games: [
        { id: "g1", href: "/college/games/g1", away: team("Away", 17, 3), home: team("Home", 34) },
        { id: "g2", href: "/college/games/g2", away: team("Level", 20), home: team("Peg", 20) },
        { id: "g3", href: "/college/games/g3", away: team("Unplayed", null), home: team("X", 0) },
      ],
    });
    expect(items.map((item) => item.key)).toEqual(["college:game:g1", "college:game:g2"]);
    expect(items[0]).toMatchObject({
      kind: "game",
      href: "/college/games/g1",
      caption: "Week 14 · Final",
      sides: [
        { name: "Away", rank: 3, score: "17", won: false },
        { name: "Home", rank: null, score: "34", won: true },
      ],
    });
    expect(items[1]).toMatchObject({ sides: [{ won: false }, { won: false }] });
  });
  test("a ranked team's card gives its record and its place", () => {
    const [team] = teamItems({
      league: "college",
      stat: "AP Top 25",
      teams: [
        {
          id: "61",
          href: "/college/teams/61",
          name: "Synthetic U",
          image: null,
          record: "12-1",
          rank: 1,
        },
      ],
    });
    expect(team).toEqual({
      kind: "team",
      key: "college:team:61",
      league: "college",
      href: "/college/teams/61",
      name: "Synthetic U",
      image: null,
      detail: "12-1",
      stat: "AP Top 25",
      value: "No. 1",
    });
  });
  test("the opening holds both leagues, and a league without data borrows the mix", () => {
    const nfl = playerItems(input);
    const college = chartItems({ ...input, league: "college" });
    const leagues = { nfl, college };
    expect(chapterItems(leagues, "all")).toEqual([...nfl, ...college]);
    expect(chapterItems(leagues, "nfl")).toBe(nfl);
    expect(chapterItems({ nfl, college: [] }, "college")).toEqual(nfl);
    expect(chapterItems({ nfl: [], college: [] }, "all")).toEqual([]);
  });
});

describe("dealing", () => {
  const card = (kind: OrbitItem["kind"], index: number) =>
    ({ kind, key: `${kind}:${index}` }) as OrbitItem;
  const pile = (kind: OrbitItem["kind"], count: number) =>
    Array.from({ length: count }, (_, index) => card(kind, index));
  /** A repeatable stand-in for `Math.random`. */
  const seeded = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
  const items = [...pile("player", 9), ...pile("chart", 7), ...pile("game", 5), ...pile("team", 2)];

  test("the kinds take turns, so the ring opens on a mix with no card twice", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { shown } = deal(dealer(items, seeded(seed)), 6);
      const kinds = shown.map((item) => item!.kind);
      expect(new Set(shown.map((item) => item!.key)).size).toBe(6);
      for (const kind of ["player", "game", "chart"] as const) expect(kinds).toContain(kind);
      kinds.forEach((kind, index) => expect(kind).not.toBe(kinds[(index + 1) % 6]));
    }
  });
  test("a different shuffle opens on different cards", () => {
    const opening = (seed: number) =>
      deal(dealer(items, seeded(seed)), 6)
        .shown.map((item) => item!.key)
        .join();
    expect(new Set([1, 2, 3, 4, 5, 6].map(opening)).size).toBeGreaterThan(3);
  });
  test("a card dealt later is never one already on the ring, and every card comes round", () => {
    let { shown, dealer: current } = deal(dealer(items, seeded(7)), 6);
    const seen = new Set(shown.map((item) => item!.key));
    for (let turn = 0; turn < 120; turn += 1) {
      const onRing = new Set(shown.map((item) => item!.key));
      const next = draw(current, onRing);
      expect(next.item).not.toBeNull();
      expect(onRing.has(next.item!.key)).toBe(false);
      shown = shown.map((item, seat) => (seat === turn % 6 ? next.item : item));
      current = next.dealer;
      seen.add(next.item!.key);
    }
    expect(seen.size).toBe(items.length);
  });
  test("a small pile comes round again, and the few ranked teams less often than the rest", () => {
    let current = dealer(items, seeded(11));
    const kinds: string[] = [];
    for (let turn = 0; turn < 70; turn += 1) {
      const next = draw(current, new Set());
      kinds.push(next.item!.kind);
      current = next.dealer;
    }
    // Seven turns a round: two for each of the large kinds, one for the teams.
    for (const kind of ["player", "chart", "game"])
      expect(kinds.filter((each) => each === kind)).toHaveLength(20);
    expect(kinds.filter((each) => each === "team")).toHaveLength(10);
  });
  test("a kind with no cards has no turn", () => {
    let current = dealer([...pile("player", 4), ...pile("chart", 4)], seeded(5));
    const kinds: string[] = [];
    for (let turn = 0; turn < 8; turn += 1) {
      const next = draw(current, new Set());
      kinds.push(next.item!.kind);
      current = next.dealer;
    }
    kinds.forEach((kind, index) => index && expect(kind).not.toBe(kinds[index - 1]));
  });
  test("a deck no larger than the ring leaves seats empty and has nothing more to deal", () => {
    const few = [...pile("player", 2), card("chart", 0)];
    const { shown, dealer: after } = deal(dealer(few, seeded(3)), 6);
    expect(shown.filter(Boolean)).toHaveLength(3);
    expect(shown.slice(3)).toEqual([null, null, null]);
    expect(draw(after, new Set(few.map((item) => item.key))).item).toBeNull();
    expect(deal(dealer([], seeded(3)), 6).shown).toEqual(Array(6).fill(null));
  });
});
