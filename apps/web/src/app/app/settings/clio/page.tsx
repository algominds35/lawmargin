import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPrimaryMembership } from "@/lib/org";
import { ClioActions } from "./clio-actions";

export default async function ClioSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const params = await searchParams;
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
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Clio connection</h1>
        <p className="mt-2 text-slate-600">
          Read-only OAuth against <code>app.clio.com</code>. Tokens are encrypted
          server-side in <code>clio_credential_refs</code>.
        </p>
      </div>

      {params.connected && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Clio connected successfully.
        </p>
      )}
      {params.error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {params.error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Status</CardTitle>
          <CardDescription>
            {connection
              ? `${connection.status} · ${connection.clio_account_name ?? "account"}`
              : "Not connected"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-600">
          {connection && (
            <ul className="space-y-1">
              <li>Region: {connection.region}</li>
              <li>
                Last sync:{" "}
                {connection.last_successful_sync_at ?? "never"}
              </li>
              <li>
                Scopes: {(connection.scopes_granted ?? []).join(", ") || "—"}
              </li>
            </ul>
          )}
          <ClioActions
            organizationId={membership.organization_id}
            connectionId={connection?.id ?? null}
            status={connection?.status ?? null}
          />
        </CardContent>
      </Card>
    </div>
  );
}
