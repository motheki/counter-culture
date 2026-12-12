import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

// Fresh-process measurement, public NFLverse GETs only when explicitly enabled.
// No Convex clients, deployment, database writes or credentials. Compare the SAME
// logical facts with reconstructed one-player-per-doc routing vs production v3.
// Reproduce: NFLVERSE_LIVE_COMPRESSION=1 bunx vp test __tests__/convex/nflverse/compression.test.ts
const measurement = String.raw`
import assert from 'node:assert/strict';
import { fetchSeason } from './convex/nflverse/source.ts';
import { consumeSeasonAsync } from './convex/nflverse/model.ts';
import { compactProjection } from './convex/nflverse/compact_projection.ts';
import * as c from './convex/compact.ts';
import { unpackStoredContent, nativeBytes, storedContentObject,
  decodedContentBytes } from './convex/content_codec.ts';
const season = Number(process.env.COMPRESSION_SEASON ?? 2023);
function fixture() {
  const rosters = Array.from({length:80}, (_,i) => ({
    gsis_id:'00-'+String(i+1).padStart(7,'0'),season:String(season),team:'KC',
    full_name:'José Player '+i,position:'QB',
  }));
  return {season,retrievedAt:'2026-11-01T00:00:00Z',teams:[
    {team_abbr:'KC',team_name:'Kansas City Chiefs'},
  ],players:rosters,rosters,schedules:[],playerStats:[],teamStats:[],plays:[],sources:[
    {name:'fixture',url:'https://example.org/fixture',rows:80,license:'test',retrievedAt:'2026-11-01T00:00:00Z'},
  ]};
}
const started = Date.now(), phases = [];
const memory = phase => phases.push({phase, rssMiB:process.memoryUsage().rss/1024**2,
  maxRSSMiB:process.resourceUsage().maxRSS/1024});
const input = process.env.COMPRESSION_SEASON ? await fetchSeason(season,fetch,false) : fixture();
memory('fetched');
const rows = Object.fromEntries(Object.entries(input).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]));
const projection = await consumeSeasonAsync(input,{statistics:false},async()=>{});
memory('modeled');
const plan = await compactProjection(projection,false,true);
memory('planned');
const plannedMs = Date.now()-started;
const planningMaxRSSMiB = process.resourceUsage().maxRSS/1024;
// Retain all non-player-detail records verbatim. Rebuild actual index/root hashes:
// placeholder/repeated hashes would spuriously compress routing metadata.
const ungrouped = plan.objects.filter(o=>!['details','detailIndex','index','manifest'].includes(o.data.kind));
const details = plan.objects.flatMap(o=>o.data.kind==='details'?o.data.items:[]);
for (const data of details) {
  const key = 'p/'+data.player.id;
  ungrouped.push({key,data,hash:await c.contentHash(key,data)});
}
const entries = ungrouped.map(({key,hash})=>({key,hash})), pages=[];
for(let bucket=0;bucket<c.SHARDS;bucket++) {
  const rows=entries.filter(e=>c.shard(e.key)===bucket).sort((a,b)=>a.key.localeCompare(b.key));
  if (!rows.length) {pages.push(null);continue;}
  const key='@index/'+bucket,data={kind:'index',entries:rows},hash=await c.contentHash(key,data);
  ungrouped.push({key,data,hash});pages.push(hash);
}
const originalRoot=plan.objects.find(o=>o.key==='@root').data;
const data={...originalRoot,pages},key='@root';
ungrouped.push({key,data,hash:await c.contentHash(key,data)});
async function measure(objects,compressed) {
  let documentBytes=0,nativeIndexBytes=0,maxDecoded=0,maxStored=0,decodedBytes=0;
  for (const object of objects) {
    const stored=compressed?storedContentObject(object):object;
    const logicalBytes=decodedContentBytes(stored.data);
    if(compressed) assert.deepEqual(await unpackStoredContent(stored.data,object),object.data);
    const size=nativeBytes(stored);
    assert(size+512<=60000);assert(logicalBytes+512<=60000);
    documentBytes+=size;decodedBytes+=logicalBytes;
    nativeIndexBytes+=c.estimatedBytes(stored);
    maxDecoded=Math.max(maxDecoded,logicalBytes);maxStored=Math.max(maxStored,size);
  }
  return {objects:objects.length,documentBytes,nativeIndexBytes,decodedBytes,maxDecoded,maxStored,
    transportBatches:c.publicationBatches(objects,[]).length};
}
const baseline=await measure(ungrouped,false);
const compressedUngrouped=await measure(ungrouped,true);
const grouped=await measure(plan.objects,true);
assert.equal(grouped.nativeIndexBytes,plan.nativeIndexBytes);
console.log(JSON.stringify({season,rows,phases,plannedMs,planningMaxRSSMiB,elapsedMs:Date.now()-started,
  maxRSSMiB:process.resourceUsage().maxRSS/1024,players:details.length,baseline,compressedUngrouped,grouped,
  savingsPercent:100*(1-grouped.nativeIndexBytes/baseline.nativeIndexBytes)}));
`;
function run(season?: number) {
  const env = { ...process.env };
  delete env.COMPRESSION_SEASON;
  if (season !== undefined) env.COMPRESSION_SEASON = String(season);
  const child = spawnSync("node", ["--import", "tsx", "--input-type=module", "-e", measurement], {
    encoding: "utf8",
    env,
    maxBuffer: 1024 * 1024,
  });
  expect(child.status, child.stderr || child.stdout).toBe(0);
  return JSON.parse(child.stdout);
}
test("production codec roundtrips and grouping improves measured native storage estimates", () => {
  const report = run();
  expect(report.rows.rosters).toBe(80);
  expect(report.grouped.objects).toBeLessThan(report.baseline.objects);
  expect(report.grouped.nativeIndexBytes).toBeLessThan(report.baseline.nativeIndexBytes);
  expect(report.grouped.nativeIndexBytes).toBeLessThan(report.compressedUngrouped.nativeIndexBytes);
});
for (const season of [1920, 2023]) {
  test.skipIf(process.env.NFLVERSE_LIVE_COMPRESSION !== "1")(
    `fresh-process real public ${season} compression/storage plan (no live writes)`,
    () => {
      const report = run(season);
      process.stdout.write(JSON.stringify(report, null, 2) + "\n");
      expect(report.rows.rosters).toBeGreaterThan(300);
      expect(report.rows.plays).toBe(0);
      expect(report.grouped.nativeIndexBytes).toBeLessThan(report.baseline.nativeIndexBytes);
      expect(report.grouped.nativeIndexBytes).toBeLessThan(
        report.compressedUngrouped.nativeIndexBytes,
      );
      expect(report.grouped.maxDecoded).toBeLessThan(60_000);
    },
    8 * 60_000,
  );
}
