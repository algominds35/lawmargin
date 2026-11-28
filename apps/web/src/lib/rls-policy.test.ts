import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Static guard: Phase 1 migration must enable RLS and scope tenant tables
 * via current_org_ids(). Live JWT cross-tenant checks require a seeded Supabase.
 */
describe("RLS migration invariants", () => {
  const sql = readFileSync(
    path.resolve(
      __dirname,
      "../../../../supabase/migrations/20241128000001_phase1_schema.sql",
    ),
    "utf8",
  );

  it("defines current_org_ids()", () => {
    expect(sql).toContain("create or replace function public.current_org_ids()");
  });

  it("enables RLS on core tenant tables", () => {
    for (const table of [
      "organizations",
      "clio_bills",
      "clio_allocations",
      "compensation_policies",
      "calculation_runs",
      "clio_credential_refs",
    ]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it("scopes bills by current_org_ids", () => {
    expect(sql).toContain("create policy clio_bills_all");
    expect(sql).toContain("organization_id in (select public.current_org_ids())");
  });
});
