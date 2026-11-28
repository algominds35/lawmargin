import { CLIO_FIELDS, ClioClient } from "@lawmargin/clio";
import {
  mapClioAllocation,
  mapClioBill,
  mapClioLineItem,
  mapClioMatter,
  mapClioUser,
} from "./mappers";
import type { SyncContext, SyncResource, SyncStore } from "./types";

export interface RunSyncOptions {
  client: ClioClient;
  store: SyncStore;
  ctx: SyncContext;
  syncRunId: string;
  /** Skip trust bills when Clio supports type filter. */
  revenueBillsOnly?: boolean;
}

/**
 * Vertical sync order: users → matters → bills → line_items → allocations.
 * Read-only; never POSTs to Clio resource endpoints.
 */
export async function runVerticalSync(opts: RunSyncOptions): Promise<{
  stats: Record<SyncResource | "attorneys", number>;
}> {
  const { client, store, ctx, syncRunId } = opts;
  const stats: Record<string, number> = {
    users: 0,
    matters: 0,
    bills: 0,
    line_items: 0,
    allocations: 0,
    attorneys: 0,
  };
  const highWater = new Date().toISOString();

  try {
    await store.updateSyncRun(syncRunId, { status: "running" });

    for await (const page of client.paginate<Record<string, unknown>>(
      "/users.json",
      CLIO_FIELDS.users,
    )) {
      stats.users += await store.upsertUsers(
        ctx,
        page.map((r) => mapClioUser(r)),
      );
    }
    stats.attorneys = await store.ensureAttorneysFromUsers(ctx);
    await store.setCursor(ctx, "users", highWater);

    for await (const page of client.paginate<Record<string, unknown>>(
      "/matters.json",
      CLIO_FIELDS.matters,
    )) {
      stats.matters += await store.upsertMatters(
        ctx,
        page.map((r) => mapClioMatter(r)),
      );
    }
    await store.setCursor(ctx, "matters", highWater);

    const billQuery: Record<string, string | undefined> = {};
    if (opts.revenueBillsOnly !== false) {
      // Prefer revenue bills; Clio type filter when supported
      billQuery.type = "revenue";
    }
    for await (const page of client.paginate<Record<string, unknown>>(
      "/bills.json",
      CLIO_FIELDS.bills,
      billQuery,
    )) {
      stats.bills += await store.upsertBills(
        ctx,
        page.map((r) => mapClioBill(r)),
      );
    }
    await store.setCursor(ctx, "bills", highWater);

    for await (const page of client.paginate<Record<string, unknown>>(
      "/line_items.json",
      CLIO_FIELDS.line_items,
    )) {
      stats.line_items += await store.upsertLineItems(
        ctx,
        page.map((r) => mapClioLineItem(r)),
      );
    }
    await store.setCursor(ctx, "line_items", highWater);

    for await (const page of client.paginate<Record<string, unknown>>(
      "/allocations.json",
      CLIO_FIELDS.allocations,
      { status: "valid" },
    )) {
      stats.allocations += await store.upsertAllocations(
        ctx,
        page.map((r) => mapClioAllocation(r)),
      );
    }
    await store.setCursor(ctx, "allocations", highWater);

    await store.updateSyncRun(syncRunId, {
      status: "succeeded",
      stats,
      finishedAt: new Date().toISOString(),
      errorSummary: null,
    });

    return { stats: stats as Record<SyncResource | "attorneys", number> };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await store.updateSyncRun(syncRunId, {
      status: "failed",
      errorSummary: message,
      stats,
      finishedAt: new Date().toISOString(),
    });
    throw err;
  }
}
