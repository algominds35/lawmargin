import { NextResponse } from "next/server";
import { DEFAULT_PHASE1_POLICY } from "@lawmargin/compensation";
import { createClient } from "@/lib/supabase/server";

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "firm"
  );
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { name?: string };
  const name = (body.name ?? "").trim();
  if (!name) {
    return NextResponse.json({ error: "name required" }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({
      organization_id: existing.organization_id,
      existing: true,
    });
  }

  const slug = `${slugify(name)}-${user.id.slice(0, 6)}`;
  const { data: org, error: orgErr } = await supabase
    .from("organizations")
    .insert({ name, slug })
    .select("id")
    .single();
  if (orgErr) {
    return NextResponse.json({ error: orgErr.message }, { status: 500 });
  }

  const { error: memErr } = await supabase.from("organization_members").insert({
    organization_id: org.id,
    user_id: user.id,
    role: "owner",
  });
  if (memErr) {
    return NextResponse.json({ error: memErr.message }, { status: 500 });
  }

  // Seed Phase 1 default policy (draft → user activates)
  const today = new Date().toISOString().slice(0, 10);
  await supabase.from("compensation_policies").insert({
    organization_id: org.id,
    name: "% of collected legal fees (originating)",
    status: "draft",
    effective_from: today,
    version: 1,
    rules: DEFAULT_PHASE1_POLICY,
    created_by: user.id,
    updated_by: user.id,
  });

  return NextResponse.json({ organization_id: org.id, existing: false });
}
