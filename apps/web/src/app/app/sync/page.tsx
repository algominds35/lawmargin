import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPrimaryMembership } from "@/lib/org";
import { SyncPanel } from "./sync-panel";

export default async function SyncPage() {
  let membership;
  let supabase;
  try {
    ({ membership, supabase } = await getPrimaryMembership());
  } catch {
    redirect("/login");
  }
  if (!membership) redirect("/app");

  const { data: connection } = await supabase
    .from("clio_connections")
    .select("*")
    .eq("organization_id", membership.organization_id)
    .eq("status", "connected")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: runs } = await supabase
    .from("sync_runs")
    .select("*")
    .eq("organization_id", membership.organization_id)
    .order("started_at", { ascending: false })
    .limit(5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Sync</h1>
        <p className="mt-2 text-slate-600">
          Imports users → matters → bills → line items → allocations. Honors Clio
          rate limits; never calls write APIs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Manual sync</CardTitle>
          <CardDescription>
            {connection
              ? `Connected: ${connection.clio_account_name ?? connection.id}`
              : "Connect Clio before syncing."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SyncPanel
            organizationId={membership.organization_id}
            connectionId={connection?.id ?? null}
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
              <li className="py-2 text-slate-500">No sync runs yet.</li>
            )}
            {(runs ?? []).map((run) => (
              <li key={run.id} className="flex justify-between gap-4 py-2">
                <span>
                  {run.status} · {run.trigger}
                </span>
                <span className="text-slate-500">
                  {new Date(run.started_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
