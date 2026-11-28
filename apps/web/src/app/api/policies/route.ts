import { NextResponse } from "next/server";
import {
  DEFAULT_PHASE1_POLICY,
  type PolicyRules,
} from "@lawmargin/compensation";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const organizationId = new URL(request.url).searchParams.get(
    "organization_id",
  );
  if (!organizationId) {
    return NextResponse.json(
      { error: "organization_id required" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("compensation_policies")
    .select("*")
    .eq("organization_id", organizationId)
    .order("version", { ascending: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ policies: data });
}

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
    name?: string;
    percent?: number;
    status?: "draft" | "active";
    effective_from?: string;
    rules?: PolicyRules;
  };

  if (!body.organization_id || !body.name) {
    return NextResponse.json(
      { error: "organization_id and name required" },
      { status: 400 },
    );
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", body.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership || !["owner", "admin", "billing_manager"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const percent = body.percent ?? 30;
  const rules: PolicyRules = body.rules ?? {
    ...DEFAULT_PHASE1_POLICY,
    rules: [
      {
        type: "collected_fees_percent",
        percent,
        recipient: "originating_attorney",
        of: "collected_fees",
      },
    ],
  };

  if (body.status === "active") {
    await supabase
      .from("compensation_policies")
      .update({ status: "retired", effective_to: body.effective_from ?? new Date().toISOString().slice(0, 10) })
      .eq("organization_id", body.organization_id)
      .eq("status", "active");
  }

  const { data, error } = await supabase
    .from("compensation_policies")
    .insert({
      organization_id: body.organization_id,
      name: body.name,
      status: body.status ?? "draft",
      effective_from:
        body.effective_from ?? new Date().toISOString().slice(0, 10),
      version: 1,
      rules,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ policy: data });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    id?: string;
    status?: "draft" | "active" | "retired";
    percent?: number;
    name?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  const { data: policy } = await supabase
    .from("compensation_policies")
    .select("*")
    .eq("id", body.id)
    .single();
  if (!policy) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (body.status === "active") {
    await supabase
      .from("compensation_policies")
      .update({
        status: "retired",
        effective_to: new Date().toISOString().slice(0, 10),
      })
      .eq("organization_id", policy.organization_id)
      .eq("status", "active")
      .neq("id", body.id);
  }

  const rules = { ...(policy.rules as PolicyRules) };
  if (body.percent != null && rules.rules?.[0]) {
    rules.rules = [
      {
        ...rules.rules[0],
        type: "collected_fees_percent",
        percent: body.percent,
        recipient: "originating_attorney",
        of: "collected_fees",
      },
    ];
  }

  const { data, error } = await supabase
    .from("compensation_policies")
    .update({
      status: body.status ?? policy.status,
      name: body.name ?? policy.name,
      rules,
      updated_by: user.id,
    })
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ policy: data });
}
