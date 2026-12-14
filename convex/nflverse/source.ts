"use node";
import { createHash } from "node:crypto";
import { parquetMetadata, parquetRead, parquetSchema, type AsyncBuffer } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import type { SeasonInput, SourceRow } from "./model";
import { identities } from "./model_identity";
import * as c from "../compact";
import { sdv, withSdv } from "../sdv/client";
import { espnRevision, fillFranchiseEra, overlayCurrentSeason } from "../sdv/espn";
import { compactName } from "../../src/lib/convex-model";
import { inFranchiseEra } from "../../src/lib/football/franchises";
import { dataFooter } from "./parquet_footer";
import {
  SOURCE_ASSET_BYTES as ASSET_BYTES,
  SOURCE_BASE as BASE,
  SOURCE_FILE_BYTES as FILE_BYTES,
  SOURCE_VERSION,
  strongEtag,
  sameSource,
  sourceResource,
  validateSourceRevision,
  type AssetRevision,
  type SourceRevision,
} from "./source_revision";
const DECODED_BYTES = 96 * 1024 * 1024;
/** Most footer bytes read from one file: its schema and row-group index. */
const METADATA_BYTES = 4 * 1024 * 1024;
/** "PAR1", little-endian. */
const PARQUET_MAGIC = 0x31524150;
const MAX_ROWS = 120_000;
const bio = [
  "gsis_id",
  "gsis_it_id",
  "esb_id",
  "espn_id",
  "pfr_id",
  "full_name",
  "first_name",
  "last_name",
  "name",
  "source_record_id",
  "birth_date",
  "display_name",
  "player_name",
  "player_display_name",
  "position",
  "team",
  "latest_team",
  "last_season",
  "jersey_number",
  "height",
  "weight",
  "college",
  "college_name",
  "headshot_url",
  "headshot",
  "status",
  "season",
  "week",
];
const metrics = [
  "completions",
  "attempts",
  "passing_yards",
  "passing_tds",
  "passing_interceptions",
  "interceptions",
  "sacks_suffered",
  "sacks",
  "sack_yards_lost",
  "sack_yards",
  "carries",
  "rushing_yards",
  "rushing_tds",
  "receptions",
  "targets",
  "receiving_yards",
  "receiving_tds",
  "fumbles_total",
  "fumbles_lost_total",
  "def_tackles_solo",
  "def_tackles_for_loss",
  "def_sacks",
  "def_qb_hits",
  "def_interceptions",
  "def_interception_yards",
  "def_pass_defended",
  "def_tds",
  "fg_made",
  "fg_att",
  "pat_made",
  "pat_att",
  "pt_att",
  "pt_yards",
  "pt_inside_20",
  "kickoff_returns",
  "kickoff_return_yards",
  "punt_returns",
  "punt_return_yards",
  "fantasy_points",
];
export type Dataset =
  | "teams"
  | "players"
  | "rosters"
  | "schedules"
  | "playerStats"
  | "teamStats"
  | "plays";
export interface Asset {
  dataset: Dataset;
  path: string;
  columns: string[];
  required: string[];
}
/** Same canonical paths and WEEK grain as nflreadpy; no alternate summary releases. */
export function seasonAssets(season: number, includePlays = true): Asset[] {
  if (!Number.isInteger(season) || season < 1920 || season > new Date().getUTCFullYear())
    throw new Error("INVALID_SEASON");
  const weekly = [
    "season",
    "season_type",
    "week",
    "game_id",
    "team",
    "recent_team",
    "opponent_team",
    "opponent",
    ...metrics,
  ];
  const assets: Asset[] = [
    {
      dataset: "teams",
      path: "teams/teams_colors_logos",
      required: ["team_abbr", "team_name"],
      columns: [
        "team_abbr",
        "team_name",
        "team_conf",
        "team_division",
        "team_logo_espn",
        "team_color",
        "team_color2",
      ],
    },
    {
      dataset: "players",
      path: "players/players",
      required: ["gsis_id"],
      columns: bio,
    },
    {
      dataset: "rosters",
      path: `rosters/roster_${season}`,
      required: ["season", "team"],
      columns: bio,
    },
    {
      dataset: "schedules",
      path: "schedules/games",
      required: ["season", "game_id", "game_type", "week", "home_team", "away_team", "gameday"],
      columns: [
        "season",
        "game_id",
        "game_type",
        "week",
        "home_team",
        "away_team",
        "gameday",
        "gametime",
        "home_score",
        "away_score",
        "espn",
      ],
    },
    ...(season >= 1999
      ? [
          {
            dataset: "playerStats" as const,
            path: `stats_player/stats_player_week_${season}`,
            required: ["season", "season_type", "week", "player_id"],
            columns: [
              ...new Set([
                ...weekly,
                ...bio,
                "player_id",
                // Identity evidence must survive projection even when it is not a
                // display field: incomplete provider IDs must still fail closed.
                "name",
                "first_name",
                "last_name",
                "position_group",
                "source_record_id",
              ]),
            ],
          },
          {
            dataset: "teamStats" as const,
            path: `stats_team/stats_team_week_${season}`,
            required: ["season", "season_type", "week", "team"],
            columns: weekly,
          },
          {
            dataset: "plays" as const,
            path: `pbp/play_by_play_${season}`,
            required: ["season", "game_id", "play_id", "desc"],
            columns: [
              "season",
              "season_type",
              "game_id",
              "play_id",
              "play_deleted",
              "desc",
              "qtr",
              "time",
              "touchdown",
              "safety",
              "defensive_two_point_conv",
              "defensive_extra_point_conv",
              "field_goal_result",
              "extra_point_result",
              "two_point_conv_result",
            ],
          },
        ]
      : []),
  ];
  return includePlays ? assets : assets.filter((asset) => asset.dataset !== "plays");
}
function allowed(url: string, redirect: boolean) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hash ||
    !(
      (u.href.startsWith(BASE) && !u.search) ||
      (redirect && u.hostname === "release-assets.githubusercontent.com")
    )
  )
    throw new Error("UNEXPECTED_SOURCE_URL");
}
/** Header-only, cross-run source probe. Validators belong to asset bytes, never
 * to the GitHub redirect or an expiring signed CDN URL. Unsupported HEAD/ETags
 * fail closed instead of accidentally downloading a file or reporting a no-op. */
export async function probeSeason(
  season: number,
  retention: c.Retention,
  previous: SourceRevision | null,
  fetcher: typeof fetch = fetch,
  signal: AbortSignal = AbortSignal.timeout(90_000),
): Promise<{ revision: SourceRevision; unchanged: boolean }> {
  signal = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
  const revision: SourceRevision = {
    version: SOURCE_VERSION,
    projectionVersion: c.PROJECTION_VERSION,
    season,
    retention,
    assets: [],
  };
  for (const asset of seasonAssets(season, c.retainPlays(season, retention))) {
    const url = `${BASE}${asset.path}.parquet`;
    const old = previous?.assets.find((a) => a.url === url);
    let target = url;
    for (let redirects = 0; redirects <= 3; redirects++) {
      signal.throwIfAborted();
      allowed(target, redirects > 0);
      // Never send a byte validator to the redirect resource itself.
      const resource = sourceResource(target);
      const conditional =
        new URL(target).hostname === "release-assets.githubusercontent.com" &&
        old &&
        old.resource === resource &&
        strongEtag(old.etag);
      const response = await fetcher(target, {
        method: "HEAD",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal,
        headers: conditional ? { "If-None-Match": old.etag } : {},
      });
      await response.body?.cancel();
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location || redirects === 3) throw new Error("SOURCE_REDIRECT_LIMIT");
        target = new URL(location, target).href;
        continue;
      }
      const etag = response.headers.get("etag");
      if (!strongEtag(etag)) throw new Error("INVALID_SOURCE_VALIDATOR");
      if (response.status === 304) {
        if (!conditional || !old || etag !== old.etag) throw new Error("INVALID_SOURCE_304");
        revision.assets.push({ url, resource, etag, size: old.size });
      } else {
        if (response.status !== 200) throw new Error(`SOURCE_HTTP_${response.status}`);
        const size = Number(response.headers.get("content-length"));
        if (!Number.isSafeInteger(size) || size < 12 || size > ASSET_BYTES)
          throw new Error("INVALID_SOURCE_SIZE");
        revision.assets.push({ url, resource, etag, size });
      }
      break;
    }
  }
  validateSourceRevision(revision);
  return { revision, unchanged: sameSource(previous, revision) };
}

/** Bounded credential-free download. Redirects may only reach GitHub's release CDN. */
export async function download(url: string, fetcher: typeof fetch = fetch): Promise<ArrayBuffer> {
  allowed(url, false);
  const signal = AbortSignal.timeout(90_000);
  let response: Response | undefined;
  for (let redirects = 0; redirects <= 3; redirects++) {
    response = await fetcher(url, {
      redirect: "manual",
      credentials: "omit",
      signal,
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || redirects === 3) throw new Error("SOURCE_REDIRECT_LIMIT");
    url = new URL(location, url).href;
    allowed(url, true);
  }
  return readResponse(response, FILE_BYTES);
}
async function readResponse(response: Response | undefined, limit: number): Promise<ArrayBuffer> {
  if (!response?.ok || !response.body) {
    await response?.body?.cancel();
    throw new Error(`SOURCE_HTTP_${response?.status ?? 0}`);
  }
  const length = Number(response.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 0 || length > limit) {
    await response.body.cancel();
    throw new Error("SOURCE_TOO_LARGE");
  }
  const reader = response.body.getReader();
  // Release each network chunk immediately when the bounded size is known; the
  // old path retained a complete chunk list plus a second full-file copy.
  const allocated = length ? new Uint8Array(length) : undefined;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const offset = bytes;
      if ((bytes += value.byteLength) > limit) throw new Error("SOURCE_TOO_LARGE");
      if (allocated) {
        if (bytes > length) throw new Error("TRUNCATED_SOURCE");
        allocated.set(value, offset);
      } else chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  if (length && bytes !== length) throw new Error("TRUNCATED_SOURCE");
  if (allocated) return allocated.buffer;
  const file = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    file.set(chunk, offset);
    offset += chunk.length;
  }
  return file.buffer;
}
/** Selected-column HTTP ranges, pinned to one public release asset version.
 * Only the 4-byte header and each requested bounded slice live in memory. Servers
 * that ignore ranges retain the original bounded whole-file fallback. */
export async function rangeSource(
  url: string,
  fetcher: typeof fetch = fetch,
  expected?: AssetRevision,
  signal: AbortSignal = AbortSignal.timeout(90_000),
): Promise<AsyncBuffer> {
  allowed(url, false);
  signal = AbortSignal.any([signal, AbortSignal.timeout(90_000)]);
  if (expected && (expected.url !== url || !strongEtag(expected.etag)))
    throw new Error("INVALID_SOURCE_REVISION");
  let target = url;
  let etag: string | null = expected?.etag ?? null;
  async function request(range: string) {
    for (let redirects = 0; redirects <= 3; redirects++) {
      const response = await fetcher(target, {
        redirect: "manual",
        credentials: "omit",
        signal,
        headers: { Range: range, ...(etag ? { "If-Match": etag } : {}) },
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) {
        if (expected && sourceResource(target) !== expected.resource) {
          await response.body?.cancel();
          throw new Error("SOURCE_REVISION_CHANGED");
        }
        return response;
      }
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || redirects === 3) throw new Error("SOURCE_REDIRECT_LIMIT");
      target = new URL(location, target).href;
      allowed(target, true);
    }
    throw new Error("SOURCE_REDIRECT_LIMIT");
  }
  // Azure's release CDN rejects suffix ranges; obtain size from an explicit range.
  const first = await request("bytes=0-3");
  if (first.status === 200) {
    if (
      expected &&
      (first.headers.get("etag") !== expected.etag ||
        Number(first.headers.get("content-length")) !== expected.size)
    ) {
      await first.body?.cancel();
      throw new Error("SOURCE_REVISION_CHANGED");
    }
    return readResponse(first, FILE_BYTES);
  }
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(first.headers.get("content-range") ?? "");
  const size = Number(match?.[3]);
  etag = first.headers.get("etag");
  if (expected && (etag !== expected.etag || size !== expected.size)) {
    await first.body?.cancel();
    throw new Error("SOURCE_REVISION_CHANGED");
  }
  if (
    first.status !== 206 ||
    !match ||
    !Number.isSafeInteger(size) ||
    size < 12 ||
    size > ASSET_BYTES ||
    Number(match[1]) !== 0 ||
    Number(match[2]) !== 3 ||
    !etag ||
    etag.startsWith("W/")
  ) {
    await first.body?.cancel();
    throw new Error("INVALID_SOURCE_RANGE");
  }
  const header = await readResponse(first, 4);
  if (header.byteLength !== 4) throw new Error("TRUNCATED_SOURCE");
  let transferred = 4;
  return {
    byteLength: size,
    async slice(start, end = size) {
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        end < start ||
        end > size
      )
        throw new Error("INVALID_SOURCE_RANGE");
      if (start === end) return new ArrayBuffer(0);
      if (start === 0 && end === 4) return header;
      if ((transferred += end - start) > 2 * FILE_BYTES) throw new Error("SOURCE_TRANSFER_LIMIT");
      const response = await request(`bytes=${start}-${end - 1}`);
      if (
        response.status !== 206 ||
        response.headers.get("etag") !== etag ||
        response.headers.get("content-range") !== `bytes ${start}-${end - 1}/${size}`
      ) {
        await response.body?.cancel();
        throw new Error("SOURCE_RANGE_CHANGED");
      }
      const bytes = await readResponse(response, end - start);
      if (bytes.byteLength !== end - start) throw new Error("TRUNCATED_SOURCE");
      return bytes;
    },
  };
}
function sourceValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" || typeof value === "bigint") return String(value);
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "1" : "0";
  throw new Error("UNEXPECTED_SOURCE_VALUE");
}
export async function decodeAsset(
  file: AsyncBuffer,
  asset: Asset,
  season: number,
): Promise<SourceRow[]> {
  if (file.byteLength < 12 || file.byteLength > ASSET_BYTES) throw new Error("INVALID_SOURCE_SIZE");
  const tail = new DataView(await file.slice(file.byteLength - 8, file.byteLength));
  const footerBytes = tail.getUint32(0, true);
  if (footerBytes > file.byteLength - 8) throw new Error("SOURCE_METADATA_TOO_LARGE");
  const footerStart = file.byteLength - footerBytes - 8;
  let footer: ArrayBuffer;
  if (footerBytes <= METADATA_BYTES) footer = await file.slice(footerStart, file.byteLength);
  else {
    // Only attached key-value metadata makes a footer this large. The fields
    // that describe the data come first; nothing past them is downloaded.
    if (tail.getUint32(4, true) !== PARQUET_MAGIC) throw new Error("INVALID_SOURCE_FILE");
    footer = dataFooter(
      new Uint8Array(await file.slice(footerStart, footerStart + METADATA_BYTES)),
    );
  }
  const metadata = parquetMetadata(footer);
  if (
    metadata.num_rows < 0n ||
    metadata.num_rows > BigInt(MAX_ROWS) ||
    metadata.schema.length > 1024
  )
    throw new Error("SOURCE_ROW_LIMIT");
  const names = new Set(parquetSchema(metadata).children.map((c) => c.element.name));
  if (asset.required.some((c) => !names.has(c)))
    throw new Error(`SOURCE_SCHEMA_CHANGED:${asset.dataset}`);
  const columns = asset.columns.filter((c) => names.has(c));
  let expanded = 0;
  for (const group of metadata.row_groups) {
    for (const column of group.columns) {
      const m = column.meta_data;
      if (m && columns.includes(m.path_in_schema[0])) expanded += Number(m.total_uncompressed_size);
    }
  }
  if (!Number.isSafeInteger(expanded) || expanded < 0 || expanded > DECODED_BYTES)
    throw new Error("SOURCE_EXPANSION_LIMIT");
  const admitted = admission(asset, season);
  // Consume column chunks directly: parquetReadObjects also assembles a wide
  // dictionary-mode object per row, then used to duplicate it during normalization.
  // Read each group once, one selected column at a time. Artificial row windows
  // repeatedly decode overlapping dictionary/data pages; parallel columns retain
  // all their decompressed buffers together. Neither is needed for flat sources.
  const shape = columns.map((name) => [name, ""]);
  let rowStart = 0;
  for (const group of metadata.row_groups) {
    const rowEnd = rowStart + Number(group.num_rows);
    if (!Number.isSafeInteger(rowEnd) || rowEnd < rowStart || rowEnd > Number(metadata.num_rows))
      throw new Error("SOURCE_COUNT_MISMATCH");
    const decoded = Array.from(
      { length: rowEnd - rowStart },
      () => Object.fromEntries(shape) as SourceRow,
    );
    const counts = new Map(columns.map((name) => [name, 0]));
    // Hyparquet does not await callback exceptions; capture and rethrow after its
    // column promises settle, rather than leaking an unhandled rejection.
    let decodeError: unknown;
    for (const column of columns) {
      await parquetRead({
        file,
        metadata,
        columns: [column],
        compressors,
        rowStart,
        rowEnd,
        onChunk: ({ columnName, columnData, rowStart: start, rowEnd: end }) => {
          try {
            const first = Math.max(start, rowStart),
              last = Math.min(end, rowEnd);
            for (let row = first; row < last; row++)
              decoded[row - rowStart][columnName] = sourceValue(columnData[row - start]);
            counts.set(columnName, (counts.get(columnName) ?? 0) + Math.max(0, last - first));
          } catch (error) {
            decodeError = error;
          }
        },
      });
    }
    if (decodeError) throw decodeError;
    if ([...counts.values()].some((count) => count !== decoded.length))
      throw new Error("SOURCE_COUNT_MISMATCH");
    for (const native of decoded) admitted.add(native);
    rowStart = rowEnd;
  }
  if (rowStart !== Number(metadata.num_rows)) throw new Error("SOURCE_COUNT_MISMATCH");
  return admitted.finish();
}
const PROVIDER_IDS = ["gsis_id", "gsis_it_id", "esb_id", "espn_id", "pfr_id"] as const;
const blank = (value: string | undefined) =>
  !value?.trim() || /^(?:NA|N\/A|NULL|NaN|\\N)$/i.test(value.trim());
const personKey = (name: string | undefined, birthDate: string | undefined) => {
  const compact = compactName(name ?? "");
  const day = birthDate?.trim().slice(0, 10) ?? "";
  return compact && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${compact}|${day}` : null;
};
/** One identity across seasons for a person no publisher identifies. Until the
 * mid-1990s a season's roster file gives a player a name and a birth date and no
 * provider id, so each season's record stood alone and a career was split into
 * one player per year.
 *
 * A name alone never joins two records; a name and a birth date together do.
 * Such a record takes the provider ids of the all-history player record with
 * the same pair, when exactly one has it and the crosswalk resolves it, and so
 * shares that player's identity in every season. Otherwise its id is derived
 * from the pair instead of from the season's file. A record without a birth
 * date keeps its season's observation id. Returns new rows; the input rows are
 * never mutated. */
export function linkRosterPeople(
  rosters: SourceRow[],
  players: SourceRow[],
): { rosters: SourceRow[]; linked: number; derived: number; local: number } {
  if (!rosters.some((row) => row.source_record_id))
    return { rosters, linked: 0, derived: 0, local: 0 };
  // The name a player is known by, then the legal one: the directory lists both.
  const known = new Map<string, number[]>();
  const legal = new Map<string, number[]>();
  players.forEach((row, index) => {
    for (const [names, name] of [
      [known, row.display_name],
      [legal, `${row.first_name ?? ""}${row.last_name ?? ""}`],
    ] as const) {
      const key = personKey(name, row.birth_date);
      if (key) names.set(key, [...(names.get(key) ?? []), index]);
    }
  });
  // Copying a player record's ids adds no alias the crosswalk lacks, so what
  // resolves here resolves the same way when the season is modelled.
  const identity = identities([...players, ...rosters]);
  let linked = 0,
    derived = 0,
    local = 0;
  const result = rosters.map((row) => {
    if (!row.source_record_id) return row;
    const key = personKey(
      blank(row.full_name) ? `${row.first_name ?? ""}${row.last_name ?? ""}` : row.full_name,
      row.birth_date,
    );
    if (!key) {
      local++;
      return row;
    }
    const matches = known.get(key) ?? legal.get(key) ?? [];
    const person = matches.length === 1 ? players[matches[0]] : null;
    if (person && identity.resolve(person) !== null) {
      const identified = { ...row };
      delete identified.source_record_id;
      for (const id of PROVIDER_IDS) if (!blank(person[id])) identified[id] = person[id];
      linked++;
      return identified;
    }
    derived++;
    return {
      ...row,
      source_record_id:
        "roster-" +
        createHash("sha256")
          .update(JSON.stringify(["person", key]))
          .digest("hex")
          .slice(0, 20),
    };
  });
  return { rosters: result, linked, derived, local };
}
/** Shared admission for every decoder: season scope, observation-local roster
 * identity and the decoded-size ceiling are properties of the data, not of the
 * code that read the bytes. */
function admission(asset: Asset, season: number) {
  const rows: SourceRow[] = [];
  const occurrences = new Map<string, number>();
  let bytes = 0;
  return {
    add(native: SourceRow) {
      if (native.season && Number(native.season) !== season) {
        if (asset.dataset === "schedules") return;
        throw new Error(`SOURCE_SEASON_MISMATCH:${asset.dataset}`);
      }
      if (asset.dataset === "rosters" && PROVIDER_IDS.every((key) => blank(native[key]))) {
        // Identify this source observation, not a person inferred from a name.
        // Full row + duplicate occurrence keeps same-name people separate, and
        // the season-specific asset path keeps years apart. linkRosterPeople
        // then joins the seasons of a record that also carries a birth date.
        const record = JSON.stringify(
          Object.entries(native).sort(([a], [b]) => a.localeCompare(b)),
        );
        const occurrence = occurrences.get(record) ?? 0;
        occurrences.set(record, occurrence + 1);
        native.source_record_id =
          "roster-" +
          createHash("sha256")
            .update(JSON.stringify([asset.path, record, occurrence]))
            .digest("hex")
            .slice(0, 20);
      }
      if ((bytes += Buffer.byteLength(JSON.stringify(native))) > DECODED_BYTES)
        throw new Error("SOURCE_EXPANSION_LIMIT");
      if (rows.length >= MAX_ROWS) throw new Error("SOURCE_ROW_LIMIT");
      rows.push(native);
    },
    finish() {
      if (["teams", "players", "rosters"].includes(asset.dataset) && !rows.length)
        throw new Error(`EMPTY_SOURCE:${asset.dataset}`);
      return rows;
    },
  };
}
/** Release datasets sportsdataverse publishes a loader for are read by the
 * library (download, Parquet decode, id normalization). The rows then pass the
 * same admission as every other source. */
const LIBRARY_LOADERS = {
  rosters: (season: number) => sdv.nfl.loadNflRosters({ seasons: season }),
  plays: (season: number, columns: string[]) =>
    sdv.nfl.loadNflPbp({ seasons: season, columns: columns as never[] }),
} as const;
export function libraryDataset(dataset: Dataset): dataset is keyof typeof LIBRARY_LOADERS {
  return Object.hasOwn(LIBRARY_LOADERS, dataset);
}
export async function loadLibraryAsset(
  asset: Asset,
  season: number,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<SourceRow[]> {
  if (!libraryDataset(asset.dataset)) throw new Error("UNSUPPORTED_LIBRARY_DATASET");
  const load = LIBRARY_LOADERS[asset.dataset];
  const loaded: Record<string, unknown>[] = await withSdv(fetcher, signal, () =>
    load(season, asset.columns),
  );
  if (loaded.length > MAX_ROWS) throw new Error("SOURCE_ROW_LIMIT");
  // A whole-file read exposes the published schema; a column selection returns
  // every requested name, null-filled when the file lacks it, so a required
  // column that is null in every row is a missing column.
  const present = new Set(loaded.length ? Object.keys(loaded[0]) : asset.required);
  if (
    asset.required.some(
      (name) =>
        !present.has(name) ||
        (loaded.length > 0 &&
          asset.dataset === "plays" &&
          loaded.every((row) => row[name] === null || row[name] === undefined)),
    )
  )
    throw new Error(`SOURCE_SCHEMA_CHANGED:${asset.dataset}`);
  const columns = asset.columns.filter((name) => present.has(name));
  const admitted = admission(asset, season);
  for (const row of loaded) {
    const native: SourceRow = {};
    for (const name of columns) native[name] = sourceValue(row[name]);
    admitted.add(native);
  }
  return admitted.finish();
}
/** Source bytes exist only in action memory; only typed domain records are persisted. */
export async function fetchSeason(
  season: number,
  fetcher: typeof fetch = fetch,
  includePlays = true,
  revision?: SourceRevision,
  signal?: AbortSignal,
): Promise<SeasonInput> {
  const assets = seasonAssets(season, includePlays);
  if (revision) {
    validateSourceRevision(revision);
    if (
      revision.season !== season ||
      assets.length !== revision.assets.length ||
      assets.some((a, i) => `${BASE}${a.path}.parquet` !== revision.assets[i].url)
    )
      throw new Error("SOURCE_REVISION_MISMATCH");
  }
  const input: SeasonInput = {
    season,
    retrievedAt: new Date().toISOString(),
    teams: [],
    players: [],
    rosters: [],
    schedules: [],
    playerStats: [],
    teamStats: [],
    plays: [],
    sources: [],
  };
  // Sequential decoding bounds peak memory, especially for wide play-by-play files.
  for (const asset of assets) {
    const url = `${BASE}${asset.path}.parquet`;
    const rows = libraryDataset(asset.dataset)
      ? await loadLibraryAsset(asset, season, fetcher, signal)
      : await decodeAsset(
          await rangeSource(
            url,
            fetcher,
            revision?.assets.find((a) => a.url === url),
            signal,
          ),
          asset,
          season,
        );
    input[asset.dataset] = rows;
    input.sources.push({
      name: `NFLverse · ${asset.dataset}`,
      url,
      retrievedAt: input.retrievedAt,
      rows: rows.length,
      license: "CC-BY-4.0",
    });
  }
  // Before ESPN athletes are attached: a record that takes a player's ids here
  // is one the crosswalk already names.
  input.rosters = linkRosterPeople(input.rosters, input.players).rosters;
  // ESPN, through sportsdataverse, supplies what the release data does not:
  // every schedule and result from 1970 to 1998 and the box scores it holds for
  // those years, and final scores of the current season ahead of the releases.
  if (inFranchiseEra(season)) await fillFranchiseEra(input, fetcher, signal);
  else if (revision?.espn !== undefined) await overlayCurrentSeason(input, fetcher, signal);
  return input;
}
/** Probe every source of a season: release asset validators plus the ESPN facts
 * that can change the projection. Registered refreshes use this; `probeSeason`
 * remains the header-only release probe. */
export async function probeSources(
  season: number,
  retention: c.Retention,
  previous: SourceRevision | null,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ revision: SourceRevision; unchanged: boolean }> {
  const { revision } = await probeSeason(season, retention, previous, fetcher, signal);
  const espn = await espnRevision(season, retention, fetcher, signal);
  if (espn !== undefined) revision.espn = espn;
  validateSourceRevision(revision);
  return { revision, unchanged: sameSource(previous, revision) };
}
