import { NextResponse } from "next/server";
import { runVerticalSync } from "@lawmargin/sync";
import { getClioClientForConnection } from "@/lib/clio-access";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseSyncStore } from "@/lib/sync-store";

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
    connection_id?: string;
  };
  if (!body.organization_id || !body.connection_id) {
    return NextResponse.json(
      { error: "organization_id and connection_id required" },
      { status: 400 },
    );
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", body.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (
    !membership ||
    !["owner", "admin", "billing_manager"].includes(membership.role)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { client, connection, service } = await getClioClientForConnection(
      body.connection_id,
    );
    if (connection.organization_id !== body.organization_id) {
      return NextResponse.json({ error: "Connection mismatch" }, { status: 400 });
    }

    const { data: run, error: runErr } = await service
      .from("sync_runs")
      .insert({
        organization_id: body.organization_id,
        clio_connection_id: body.connection_id,
        trigger: "manual",
        status: "queued",
      })
      .select("id")
      .single();
    if (runErr) throw runErr;

    const store = createSupabaseSyncStore(service);
    const { stats } = await runVerticalSync({
      client,
      store,
      ctx: {
        organizationId: body.organization_id,
        clioConnectionId: body.connection_id,
      },
      syncRunId: run.id,
    });

    await service
      .from("clio_connections")
      .update({ last_successful_sync_at: new Date().toISOString() })
      .eq("id", body.connection_id);

    return NextResponse.json({ ok: true, sync_run_id: run.id, stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
