import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";
import { getPrimaryMembership } from "@/lib/org";
import { RunCalculator } from "./run-calculator";

export default async function ReportsPage() {
  let membership;
  let supabase;
  try {
    ({ membership, supabase } = await getPrimaryMembership());
  } catch {
    redirect("/login");
  }
  if (!membership) redirect("/app");

  const { data: policy } = await supabase
    .from("compensation_policies")
    .select("*")
    .eq("organization_id", membership.organization_id)
    .eq("status", "active")
    .maybeSingle();

  const { data: runs } = await supabase
    .from("calculation_runs")
    .select("*")
    .eq("organization_id", membership.organization_id)
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Reports</h1>
        <p className="mt-2 text-slate-600">
          Draft calculation runs with per-attorney credits and review flags.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Run calculation</CardTitle>
          <CardDescription>
            {policy
              ? `Active policy: ${policy.name}`
              : "Activate a policy first."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RunCalculator
            organizationId={membership.organization_id}
            policyId={policy?.id ?? null}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent runs</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-slate-100 text-sm">
            {(runs ?? []).length === 0 && (
              <li className="py-2 text-slate-500">No runs yet.</li>
            )}
            {(runs ?? []).map((run) => {
              const totals = (run.totals ?? {}) as {
                creditTotal?: number;
                flaggedAllocationCount?: number;
              };
              return (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    <Link
                      href={`/app/reports/${run.id}`}
                      className="font-medium text-brand hover:underline"
                    >
                      {run.period_start} → {run.period_end}
                    </Link>
                    <p className="text-slate-500">
                      {run.status} · credits{" "}
                      {formatMoney(Number(totals.creditTotal ?? 0))} · flags{" "}
                      {totals.flaggedAllocationCount ?? 0}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
