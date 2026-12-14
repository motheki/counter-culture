/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as cadence from "../cadence.js";
import type * as careers_fetch from "../careers/fetch.js";
import type * as careers_model from "../careers/model.js";
import type * as careers_store from "../careers/store.js";
import type * as cfb from "../cfb.js";
import type * as cfb_acquire from "../cfb/acquire.js";
import type * as cfb_ingest from "../cfb/ingest.js";
import type * as cfb_live_box from "../cfb/live_box.js";
import type * as cfb_model from "../cfb/model.js";
import type * as cfb_publish from "../cfb/publish.js";
import type * as cfb_recruiting from "../cfb/recruiting.js";
import type * as cfb_recruiting_model from "../cfb/recruiting_model.js";
import type * as cfb_recruiting_store from "../cfb/recruiting_store.js";
import type * as cfb_results from "../cfb/results.js";
import type * as cfb_scoreboard from "../cfb/scoreboard.js";
import type * as cfb_store from "../cfb/store.js";
import type * as cfb_stored from "../cfb/stored.js";
import type * as compact from "../compact.js";
import type * as content_codec from "../content_codec.js";
import type * as content_encoding from "../content_encoding.js";
import type * as crons from "../crons.js";
import type * as football from "../football.js";
import type * as insights_fetch from "../insights/fetch.js";
import type * as insights_model from "../insights/model.js";
import type * as insights_read from "../insights/read.js";
import type * as insights_store from "../insights/store.js";
import type * as native from "../native.js";
import type * as nflverse_bootstrap_proof from "../nflverse/bootstrap_proof.js";
import type * as nflverse_checkpoint from "../nflverse/checkpoint.js";
import type * as nflverse_compact_projection from "../nflverse/compact_projection.js";
import type * as nflverse_derived from "../nflverse/derived.js";
import type * as nflverse_documents from "../nflverse/documents.js";
import type * as nflverse_leaders from "../nflverse/leaders.js";
import type * as nflverse_model from "../nflverse/model.js";
import type * as nflverse_model_identity from "../nflverse/model_identity.js";
import type * as nflverse_model_metrics from "../nflverse/model_metrics.js";
import type * as nflverse_model_values from "../nflverse/model_values.js";
import type * as nflverse_parquet_footer from "../nflverse/parquet_footer.js";
import type * as nflverse_profile_read from "../nflverse/profile_read.js";
import type * as nflverse_profile_rows from "../nflverse/profile_rows.js";
import type * as nflverse_profiles from "../nflverse/profiles.js";
import type * as nflverse_refresh from "../nflverse/refresh.js";
import type * as nflverse_refresh_runner from "../nflverse/refresh_runner.js";
import type * as nflverse_source from "../nflverse/source.js";
import type * as nflverse_source_revision from "../nflverse/source_revision.js";
import type * as nflverse_storage from "../nflverse/storage.js";
import type * as pack from "../pack.js";
import type * as player_bloom from "../player_bloom.js";
import type * as questions from "../questions.js";
import type * as read from "../read.js";
import type * as sdv_client from "../sdv/client.js";
import type * as sdv_espn from "../sdv/espn.js";
import type * as sdv_espn_rows from "../sdv/espn_rows.js";
import type * as search from "../search.js";
import type * as search_model from "../search/model.js";
import type * as search_sync from "../search/sync.js";
import type * as validators from "../validators.js";

import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  cadence: typeof cadence;
  "careers/fetch": typeof careers_fetch;
  "careers/model": typeof careers_model;
  "careers/store": typeof careers_store;
  cfb: typeof cfb;
  "cfb/acquire": typeof cfb_acquire;
  "cfb/ingest": typeof cfb_ingest;
  "cfb/live_box": typeof cfb_live_box;
  "cfb/model": typeof cfb_model;
  "cfb/publish": typeof cfb_publish;
  "cfb/recruiting": typeof cfb_recruiting;
  "cfb/recruiting_model": typeof cfb_recruiting_model;
  "cfb/recruiting_store": typeof cfb_recruiting_store;
  "cfb/results": typeof cfb_results;
  "cfb/scoreboard": typeof cfb_scoreboard;
  "cfb/store": typeof cfb_store;
  "cfb/stored": typeof cfb_stored;
  compact: typeof compact;
  content_codec: typeof content_codec;
  content_encoding: typeof content_encoding;
  crons: typeof crons;
  football: typeof football;
  "insights/fetch": typeof insights_fetch;
  "insights/model": typeof insights_model;
  "insights/read": typeof insights_read;
  "insights/store": typeof insights_store;
  native: typeof native;
  "nflverse/bootstrap_proof": typeof nflverse_bootstrap_proof;
  "nflverse/checkpoint": typeof nflverse_checkpoint;
  "nflverse/compact_projection": typeof nflverse_compact_projection;
  "nflverse/derived": typeof nflverse_derived;
  "nflverse/documents": typeof nflverse_documents;
  "nflverse/leaders": typeof nflverse_leaders;
  "nflverse/model": typeof nflverse_model;
  "nflverse/model_identity": typeof nflverse_model_identity;
  "nflverse/model_metrics": typeof nflverse_model_metrics;
  "nflverse/model_values": typeof nflverse_model_values;
  "nflverse/parquet_footer": typeof nflverse_parquet_footer;
  "nflverse/profile_read": typeof nflverse_profile_read;
  "nflverse/profile_rows": typeof nflverse_profile_rows;
  "nflverse/profiles": typeof nflverse_profiles;
  "nflverse/refresh": typeof nflverse_refresh;
  "nflverse/refresh_runner": typeof nflverse_refresh_runner;
  "nflverse/source": typeof nflverse_source;
  "nflverse/source_revision": typeof nflverse_source_revision;
  "nflverse/storage": typeof nflverse_storage;
  pack: typeof pack;
  player_bloom: typeof player_bloom;
  questions: typeof questions;
  read: typeof read;
  "sdv/client": typeof sdv_client;
  "sdv/espn": typeof sdv_espn;
  "sdv/espn_rows": typeof sdv_espn_rows;
  search: typeof search;
  "search/model": typeof search_model;
  "search/sync": typeof search_sync;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;

export declare const components: {};
