import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPrimaryMembership } from "@/lib/org";
import { PolicyForm } from "./policy-form";

export default async function PolicyPage() {
  let membership;
  let supabase;
  try {
    ({ membership, supabase } = await getPrimaryMembership());
  } catch {
    redirect("/login");
  }
  if (!membership) redirect("/app");

  const { data: policies } = await supabase
    .from("compensation_policies")
    .select("*")
    .eq("organization_id", membership.organization_id)
    .order("created_at", { ascending: false });

  const active =
    policies?.find((p) => p.status === "active") ?? policies?.[0] ?? null;
  const rules = (active?.rules ?? {}) as {
    partial_payment?: { mode?: string };
    rules?: Array<{ percent?: number }>;
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Compensation policy</h1>
        <p className="mt-2 text-slate-600">
          Phase 1 ships one rule: a percentage of collected legal fees credited to
          the matter&apos;s originating attorney. Partial payments with mixed
          fees/costs use <code>flag_unless_resolved</code>.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{active?.name ?? "Create policy"}</CardTitle>
          <CardDescription>
            Status: {active?.status ?? "none"} · mode:{" "}
            {rules.partial_payment?.mode ?? "flag_unless_resolved"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PolicyForm
            organizationId={membership.organization_id}
            policyId={active?.id ?? null}
            initialName={active?.name ?? "% of collected legal fees"}
            initialPercent={rules.rules?.[0]?.percent ?? 30}
            initialStatus={(active?.status as "draft" | "active") ?? "draft"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
