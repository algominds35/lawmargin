import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";
import { getPrimaryMembership } from "@/lib/org";

export default async function ReportDetailPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  let membership;
  let supabase;
  try {
    ({ membership, supabase } = await getPrimaryMembership());
  } catch {
    redirect("/login");
  }
  if (!membership) redirect("/app");

  const { data: run } = await supabase
    .from("calculation_runs")
    .select("*")
    .eq("id", runId)
    .eq("organization_id", membership.organization_id)
    .maybeSingle();
  if (!run) notFound();

  const { data: lines } = await supabase
    .from("calculation_line_results")
    .select(
      "*, attorneys(display_name), clio_bills(clio_id, number), clio_matters(clio_id, display_number), clio_allocations(clio_id)",
    )
    .eq("run_id", runId)
    .order("credit_amount", { ascending: false });

  const { data: reviews } = await supabase
    .from("calculation_review_items")
    .select("*")
    .eq("run_id", runId);

  const totals = (run.totals ?? {}) as {
    creditTotal?: number;
    collectedFeeBasis?: number;
    flaggedAllocationCount?: number;
  };

  type Line = NonNullable<typeof lines>[number];
  const byAttorney = new Map<string, { name: string; credit: number }>();
  for (const line of lines ?? []) {
    if (!line.attorney_id || line.needs_review) continue;
    const name =
      (line.attorneys as { display_name?: string } | null)?.display_name ??
      "Attorney";
    const prev = byAttorney.get(line.attorney_id) ?? { name, credit: 0 };
    prev.credit += Number(line.credit_amount ?? 0);
    byAttorney.set(line.attorney_id, prev);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/reports" className="text-sm text-brand hover:underline">
          ← Reports
        </Link>
        <h1 className="mt-2 font-serif text-3xl font-semibold">
          Review report
        </h1>
        <p className="mt-2 text-slate-600">
          {run.period_start} → {run.period_end} · {run.status} · engine{" "}
          {run.engine_version}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Credit total</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {formatMoney(Number(totals.creditTotal ?? 0))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Collected fee basis</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {formatMoney(Number(totals.collectedFeeBasis ?? 0))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Review flags</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {totals.flaggedAllocationCount ?? reviews?.length ?? 0}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Per-attorney credits</CardTitle>
          <CardDescription>Sum of non-flagged credit lines.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-slate-100 text-sm">
            {[...byAttorney.values()].length === 0 && (
              <li className="py-2 text-slate-500">No credits in this run.</li>
            )}
            {[...byAttorney.entries()].map(([id, row]) => (
              <li key={id} className="flex justify-between py-2">
                <span>{row.name}</span>
                <span className="font-medium">{formatMoney(row.credit)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Line detail</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Attorney</th>
                <th className="py-2 pr-3 font-medium">Matter</th>
                <th className="py-2 pr-3 font-medium">Bill</th>
                <th className="py-2 pr-3 font-medium">Allocation</th>
                <th className="py-2 pr-3 font-medium">Credit</th>
                <th className="py-2 font-medium">Review</th>
              </tr>
            </thead>
            <tbody>
              {(lines ?? []).map((line: Line) => {
                const attorney = line.attorneys as {
                  display_name?: string;
                } | null;
                const bill = line.clio_bills as {
                  clio_id?: number;
                  number?: string;
                } | null;
                const matter = line.clio_matters as {
                  clio_id?: number;
                  display_number?: string;
                } | null;
                const alloc = line.clio_allocations as {
                  clio_id?: number;
                } | null;
                return (
                  <tr key={line.id} className="border-b border-slate-50">
                    <td className="py-2 pr-3">
                      {attorney?.display_name ?? "—"}
                    </td>
                    <td className="py-2 pr-3">
                      {matter?.display_number ?? "—"}
                      {matter?.clio_id != null && (
                        <span className="text-slate-400">
                          {" "}
                          (#{matter.clio_id})
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {bill?.number ?? "—"}
                      {bill?.clio_id != null && (
                        <span className="text-slate-400">
                          {" "}
                          (#{bill.clio_id})
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {alloc?.clio_id != null ? `#${alloc.clio_id}` : "—"}
                    </td>
                    <td className="py-2 pr-3">
                      {formatMoney(Number(line.credit_amount ?? 0))}
                    </td>
                    <td className="py-2">
                      {line.needs_review ? (
                        <span className="text-amber-700">
                          {line.review_reason}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {(reviews ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Open review items</CardTitle>
            <CardDescription>
              Mixed partial payments are not credited until resolved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {(reviews ?? []).map((r) => (
                <li
                  key={r.id}
                  className="rounded-md border border-amber-100 bg-amber-50 px-3 py-2 text-amber-900"
                >
                  {r.reason} · status {r.status}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
