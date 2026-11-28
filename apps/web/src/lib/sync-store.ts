import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  SyncContext,
  SyncResource,
  SyncStore,
  UpsertClioAllocation,
  UpsertClioBill,
  UpsertClioLineItem,
  UpsertClioMatter,
  UpsertClioUser,
} from "@lawmargin/sync";

type Db = SupabaseClient;

async function resolveClioUserId(
  db: Db,
  ctx: SyncContext,
  clioId: number | null,
): Promise<string | null> {
  if (clioId == null) return null;
  const { data } = await db
    .from("clio_users")
    .select("id")
    .eq("clio_connection_id", ctx.clioConnectionId)
    .eq("clio_id", clioId)
    .maybeSingle();
  return data?.id ?? null;
}

async function resolveMatterId(
  db: Db,
  ctx: SyncContext,
  clioId: number | null,
): Promise<string | null> {
  if (clioId == null) return null;
  const { data } = await db
    .from("clio_matters")
    .select("id")
    .eq("clio_connection_id", ctx.clioConnectionId)
    .eq("clio_id", clioId)
    .maybeSingle();
  return data?.id ?? null;
}

async function resolveBillId(
  db: Db,
  ctx: SyncContext,
  clioId: number | null,
): Promise<string | null> {
  if (clioId == null) return null;
  const { data } = await db
    .from("clio_bills")
    .select("id")
    .eq("clio_connection_id", ctx.clioConnectionId)
    .eq("clio_id", clioId)
    .maybeSingle();
  return data?.id ?? null;
}

export function createSupabaseSyncStore(db: Db): SyncStore {
  return {
    async upsertUsers(ctx, rows: UpsertClioUser[]) {
      if (!rows.length) return 0;
      const payload = rows.map((r) => ({
        organization_id: ctx.organizationId,
        clio_connection_id: ctx.clioConnectionId,
        clio_id: r.clioId,
        etag: r.etag,
        name: r.name,
        email: r.email,
        enabled: r.enabled,
        subscription_type: r.subscriptionType,
        roles: r.roles,
        raw: r.raw,
        synced_at: new Date().toISOString(),
      }));
      const { error } = await db.from("clio_users").upsert(payload, {
        onConflict: "clio_connection_id,clio_id",
      });
      if (error) throw error;
      return rows.length;
    },

    async ensureAttorneysFromUsers(ctx) {
      const { data: users, error } = await db
        .from("clio_users")
        .select("id, name, subscription_type, enabled")
        .eq("clio_connection_id", ctx.clioConnectionId);
      if (error) throw error;
      let created = 0;
      for (const u of users ?? []) {
        const isAttorney =
          (u.subscription_type ?? "").toLowerCase().includes("attorney") ||
          u.enabled === true;
        if (!isAttorney) continue;
        const { data: existing } = await db
          .from("attorneys")
          .select("id")
          .eq("organization_id", ctx.organizationId)
          .eq("clio_user_id", u.id)
          .maybeSingle();
        if (existing) continue;
        const { error: insErr } = await db.from("attorneys").insert({
          organization_id: ctx.organizationId,
          display_name: u.name ?? `Clio user ${u.id}`,
          clio_user_id: u.id,
          is_active: u.enabled ?? true,
        });
        if (insErr) throw insErr;
        created += 1;
      }
      return created;
    },

    async upsertMatters(ctx, rows: UpsertClioMatter[]) {
      if (!rows.length) return 0;
      for (const r of rows) {
        const originating = await resolveClioUserId(
          db,
          ctx,
          r.originatingClioUserClioId,
        );
        const responsible = await resolveClioUserId(
          db,
          ctx,
          r.responsibleClioUserClioId,
        );
        const { error } = await db.from("clio_matters").upsert(
          {
            organization_id: ctx.organizationId,
            clio_connection_id: ctx.clioConnectionId,
            clio_id: r.clioId,
            etag: r.etag,
            display_number: r.displayNumber,
            description: r.description,
            status: r.status,
            billing_method: r.billingMethod,
            billable: r.billable,
            open_date: r.openDate,
            close_date: r.closeDate,
            originating_clio_user_id: originating,
            responsible_clio_user_id: responsible,
            clio_attorney_allocation: r.clioAttorneyAllocation,
            clio_user_allocations: r.clioUserAllocations,
            raw: r.raw,
            synced_at: new Date().toISOString(),
          },
          { onConflict: "clio_connection_id,clio_id" },
        );
        if (error) throw error;
      }
      return rows.length;
    },

    async upsertBills(ctx, rows: UpsertClioBill[]) {
      if (!rows.length) return 0;
      for (const r of rows) {
        const matterId = await resolveMatterId(db, ctx, r.primaryMatterClioId);
        const { error } = await db.from("clio_bills").upsert(
          {
            organization_id: ctx.organizationId,
            clio_connection_id: ctx.clioConnectionId,
            clio_id: r.clioId,
            etag: r.etag,
            number: r.number,
            issued_at: r.issuedAt,
            due_at: r.dueAt,
            paid_at: r.paidAt,
            state: r.state,
            kind: r.kind,
            bill_type: r.billType,
            total: r.total,
            sub_total: r.subTotal,
            services_sub_total: r.servicesSubTotal,
            paid: r.paid,
            balance: r.balance,
            pending: r.pending,
            due: r.due,
            credits_issued: r.creditsIssued,
            total_tax: r.totalTax,
            primary_matter_id: matterId,
            raw: r.raw,
            synced_at: new Date().toISOString(),
          },
          { onConflict: "clio_connection_id,clio_id" },
        );
        if (error) throw error;
      }
      return rows.length;
    },

    async upsertLineItems(ctx, rows: UpsertClioLineItem[]) {
      if (!rows.length) return 0;
      for (const r of rows) {
        const billId = await resolveBillId(db, ctx, r.billClioId);
        const matterId = await resolveMatterId(db, ctx, r.matterClioId);
        const userId = await resolveClioUserId(db, ctx, r.userClioId);
        const { error } = await db.from("clio_line_items").upsert(
          {
            organization_id: ctx.organizationId,
            clio_connection_id: ctx.clioConnectionId,
            clio_id: r.clioId,
            etag: r.etag,
            bill_id: billId,
            matter_id: matterId,
            clio_user_id: userId,
            kind: r.kind,
            line_type: r.lineType,
            date: r.date,
            quantity: r.quantity,
            price: r.price,
            sub_total: r.subTotal,
            tax: r.tax,
            secondary_tax: r.secondaryTax,
            total: r.total,
            description: r.description,
            note: r.note,
            raw: r.raw,
            synced_at: new Date().toISOString(),
          },
          { onConflict: "clio_connection_id,clio_id" },
        );
        if (error) throw error;
      }
      return rows.length;
    },

    async upsertAllocations(ctx, rows: UpsertClioAllocation[]) {
      if (!rows.length) return 0;
      for (const r of rows) {
        const billId = await resolveBillId(db, ctx, r.billClioId);
        const matterId = await resolveMatterId(db, ctx, r.matterClioId);
        const { error } = await db.from("clio_allocations").upsert(
          {
            organization_id: ctx.organizationId,
            clio_connection_id: ctx.clioConnectionId,
            clio_id: r.clioId,
            etag: r.etag,
            date: r.date,
            amount: r.amount,
            interest: r.interest,
            voided_at: r.voidedAt,
            payment_type: r.paymentType,
            bill_id: billId,
            matter_id: matterId,
            parent_clio_id: r.parentClioId,
            parent_type: r.parentType,
            is_valid: r.isValid,
            raw: r.raw,
            synced_at: new Date().toISOString(),
          },
          { onConflict: "clio_connection_id,clio_id" },
        );
        if (error) throw error;
      }
      return rows.length;
    },

    async setCursor(ctx, resource: SyncResource, updatedSince: string) {
      const { error } = await db.from("sync_cursors").upsert(
        {
          organization_id: ctx.organizationId,
          clio_connection_id: ctx.clioConnectionId,
          resource,
          updated_since: updatedSince,
        },
        { onConflict: "clio_connection_id,resource" },
      );
      if (error) throw error;
    },

    async updateSyncRun(syncRunId, patch) {
      const { error } = await db
        .from("sync_runs")
        .update({
          status: patch.status,
          error_summary: patch.errorSummary,
          stats: patch.stats,
          finished_at: patch.finishedAt,
        })
        .eq("id", syncRunId);
      if (error) throw error;
    },
  };
}
