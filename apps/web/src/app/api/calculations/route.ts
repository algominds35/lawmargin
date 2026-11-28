import { NextResponse } from "next/server";
import type { PolicyRules } from "@lawmargin/compensation";
import { loadEngineInput, persistCalculationRun } from "@/lib/calculate";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    organization_id?: string;
    policy_id?: string;
    period_start?: string;
    period_end?: string;
  };

  if (
    !body.organization_id ||
    !body.policy_id ||
    !body.period_start ||
    !body.period_end
  ) {
    return NextResponse.json(
      { error: "organization_id, policy_id, period_start, period_end required" },
      { status: 400 },
    );
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", body.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: policy } = await supabase
    .from("compensation_policies")
    .select("*")
    .eq("id", body.policy_id)
    .eq("organization_id", body.organization_id)
    .single();
  if (!policy) {
    return NextResponse.json({ error: "Policy not found" }, { status: 404 });
  }

  const { data: existingDraft } = await supabase
    .from("calculation_runs")
    .select("id")
    .eq("organization_id", body.organization_id)
    .eq("policy_id", policy.id)
    .eq("period_start", body.period_start)
    .eq("period_end", body.period_end)
    .eq("status", "draft")
    .maybeSingle();

  const input = await loadEngineInput(
    supabase,
    body.organization_id,
    policy.rules as PolicyRules,
    body.period_start,
    body.period_end,
  );

  try {
    const { runId, result } = await persistCalculationRun(supabase, {
      organizationId: body.organization_id,
      policyId: policy.id,
      policyVersion: policy.version,
      periodStart: body.period_start,
      periodEnd: body.period_end,
      existingDraftId: existingDraft?.id,
      input,
    });

    return NextResponse.json({
      run_id: runId,
      totals: result.totals,
      review_count: result.reviewItems.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const organizationId = searchParams.get("organization_id");
  const runId = searchParams.get("run_id");
  if (!organizationId) {
    return NextResponse.json(
      { error: "organization_id required" },
      { status: 400 },
    );
  }

  if (runId) {
    const { data: run } = await supabase
      .from("calculation_runs")
      .select("*")
      .eq("id", runId)
      .eq("organization_id", organizationId)
      .single();
    const { data: lines } = await supabase
      .from("calculation_line_results")
      .select("*, attorneys(display_name), clio_bills(clio_id, number), clio_matters(clio_id, display_number), clio_allocations(clio_id)")
      .eq("run_id", runId);
    const { data: reviews } = await supabase
      .from("calculation_review_items")
      .select("*")
      .eq("run_id", runId);
    return NextResponse.json({ run, lines, reviews });
  }

  const { data: runs } = await supabase
    .from("calculation_runs")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(20);
  return NextResponse.json({ runs });
}
