import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Nonces only need to outlive the signature window; keep the table small.
crons.interval(
  "purge expired request nonces",
  { hours: 1 },
  internal.automation.records.purgeExpiredNonces,
  {},
);

export default crons;
