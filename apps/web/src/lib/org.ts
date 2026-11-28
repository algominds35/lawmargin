import { createClient } from "@/lib/supabase/server";

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new Error("Unauthorized");
  }
  return { supabase, user };
}

export type MembershipWithOrg = {
  id: string;
  organization_id: string;
  user_id: string;
  role: string;
  organizations: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
  } | null;
};

export async function getPrimaryMembership() {
  const { supabase, user } = await requireUser();
  const { data: membership } = await supabase
    .from("organization_members")
    .select("*, organizations(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return {
    supabase,
    user,
    membership: membership as MembershipWithOrg | null,
  };
}
