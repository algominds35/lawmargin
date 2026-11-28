import {
  calculateCompensation,
  ENGINE_VERSION,
  type EngineInput,
  type PolicyRules,
} from "@lawmargin/compensation";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function loadEngineInput(
  db: SupabaseClient,
  organizationId: string,
  policyRules: PolicyRules,
  periodStart: string,
  periodEnd: string,
): Promise<EngineInput> {
  const [
    { data: bills },
    { data: lineItems },
    { data: allocations },
    { data: matters },
    { data: attorneys },
  ] = await Promise.all([
    db.from("clio_bills").select("*").eq("organization_id", organizationId),
    db.from("clio_line_items").select("*").eq("organization_id", organizationId),
    db
      .from("clio_allocations")
      .select("*")
      .eq("organization_id", organizationId)
      .gte("date", periodStart)
      .lte("date", periodEnd),
    db.from("clio_matters").select("*").eq("organization_id", organizationId),
    db.from("attorneys").select("*").eq("organization_id", organizationId),
  ]);

  return {
    policy: policyRules,
    periodStart,
    periodEnd,
    engineVersion: ENGINE_VERSION,
    bills: (bills ?? []).map((b) => ({
      id: b.id,
      clioId: Number(b.clio_id),
      matterId: b.primary_matter_id,
      kind: b.kind,
      billType: b.bill_type,
      state: b.state ?? "unknown",
      total: Number(b.total ?? 0),
      paid: Number(b.paid ?? 0),
      balance: Number(b.balance ?? 0),
    })),
    lineItems: (lineItems ?? [])
      .filter((li) => li.bill_id)
      .map((li) => ({
        id: li.id,
        billId: li.bill_id as string,
        matterId: li.matter_id,
        clioUserId: li.clio_user_id,
        kind: li.kind ?? "Service",
        total: Number(li.total ?? 0),
        tax: Number(li.tax ?? 0),
      })),
    allocations: (allocations ?? [])
      .filter((a) => a.date)
      .map((a) => ({
        id: a.id,
        clioId: Number(a.clio_id),
        billId: a.bill_id,
        matterId: a.matter_id,
        date: a.date as string,
        amount: Number(a.amount ?? 0),
        interest: Boolean(a.interest),
        isValid: Boolean(a.is_valid),
        voidedAt: a.voided_at,
      })),
    matters: (matters ?? []).map((m) => ({
      id: m.id,
      clioId: Number(m.clio_id),
      originatingAttorneyId: m.originating_clio_user_id,
      displayNumber: m.display_number,
    })),
    attorneys: (attorneys ?? []).map((a) => ({
      id: a.id,
      displayName: a.display_name,
      clioUserId: a.clio_user_id,
    })),
  };
}

export async function persistCalculationRun(
  db: SupabaseClient,
  args: {
    organizationId: string;
    policyId: string;
    policyVersion: number;
    periodStart: string;
    periodEnd: string;
    existingDraftId?: string | null;
    input: EngineInput;
  },
) {
  const result = calculateCompensation(args.input);

  let runId = args.existingDraftId ?? null;
  if (runId) {
    const { error } = await db
      .from("calculation_runs")
      .update({
        status: "draft",
        engine_version: result.engineVersion,
        totals: result.totals,
        updated_at: new Date().toISOString(),
      })
      .eq("id", runId)
      .eq("status", "draft");
    if (error) throw error;
    await db.from("calculation_line_results").delete().eq("run_id", runId);
    await db.from("calculation_review_items").delete().eq("run_id", runId);
  } else {
    const { data, error } = await db
      .from("calculation_runs")
      .insert({
        organization_id: args.organizationId,
        policy_id: args.policyId,
        policy_version: args.policyVersion,
        period_start: args.periodStart,
        period_end: args.periodEnd,
        status: "draft",
        engine_version: result.engineVersion,
        totals: result.totals,
      })
      .select("id")
      .single();
    if (error) throw error;
    runId = data.id;
  }

  if (result.lines.length) {
    const { error } = await db.from("calculation_line_results").insert(
      result.lines.map((l) => ({
        organization_id: args.organizationId,
        run_id: runId,
        attorney_id: l.attorneyId,
        matter_id: l.matterId,
        bill_id: l.billId,
        allocation_id: l.allocationId,
        credit_type: l.creditType,
        basis_type: l.basisType,
        basis_amount: l.basisAmount,
        rate_pct: l.ratePct,
        credit_amount: l.creditAmount,
        currency: l.currency,
        explanation: l.explanation,
        needs_review: l.needsReview,
        review_reason: l.reviewReason,
      })),
    );
    if (error) throw error;
  }

  if (result.reviewItems.length) {
    const { error } = await db.from("calculation_review_items").insert(
      result.reviewItems.map((r) => ({
        organization_id: args.organizationId,
        run_id: runId,
        clio_allocation_id: r.allocationId,
        clio_bill_id: r.billId,
        status: "open",
        reason: r.reason,
      })),
    );
    if (error) throw error;
  }

  return { runId: runId!, result };
}
