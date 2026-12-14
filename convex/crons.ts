import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// One hourly tick decides which upstream checks are due (convex/cadence.ts) and
// schedules only those: the NFL source check hourly while games are played and
// less often otherwise, college football and recruiting once on their days,
// and both leagues' results every three hours through a game night.
// The minute matters: NFLverse republishes its schedule release at about :05,
// :15, :35 and :45, landing some 80 seconds later, and a refresh that straddles
// an upload is refused by its own revision check. :50 is clear of all of them.
crons.cron("refresh cadence", "50 * * * *", internal.cadence.tick, {});
export default crons;
