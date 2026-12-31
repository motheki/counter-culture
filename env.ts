import { defineEnv, string } from "void/env";

export default defineEnv({
  // The operator endpoints fail closed in previews and local runs without a secret.
  CRON_SECRET: string().optional(),
});
