/** Persistence adapter for sync — implemented by the web app with Supabase. */

export type SyncResource =
  | "users"
  | "matters"
  | "bills"
  | "line_items"
  | "allocations";

export interface SyncContext {
  organizationId: string;
  clioConnectionId: string;
}

export interface UpsertClioUser {
  clioId: number;
  etag: string | null;
  name: string | null;
  email: string | null;
  enabled: boolean | null;
  subscriptionType: string | null;
  roles: string[] | null;
  raw: unknown;
}

export interface UpsertClioMatter {
  clioId: number;
  etag: string | null;
  displayNumber: string | null;
  description: string | null;
  status: string | null;
  billingMethod: string | null;
  billable: boolean | null;
  openDate: string | null;
  closeDate: string | null;
  originatingClioUserClioId: number | null;
  responsibleClioUserClioId: number | null;
  clioAttorneyAllocation: unknown;
  clioUserAllocations: unknown;
  raw: unknown;
}

export interface UpsertClioBill {
  clioId: number;
  etag: string | null;
  number: string | null;
  issuedAt: string | null;
  dueAt: string | null;
  paidAt: string | null;
  state: string | null;
  kind: string | null;
  billType: string | null;
  total: number | null;
  subTotal: number | null;
  servicesSubTotal: number | null;
  paid: number | null;
  balance: number | null;
  pending: number | null;
  due: number | null;
  creditsIssued: number | null;
  totalTax: number | null;
  primaryMatterClioId: number | null;
  raw: unknown;
}

export interface UpsertClioLineItem {
  clioId: number;
  etag: string | null;
  billClioId: number | null;
  matterClioId: number | null;
  activityClioId: number | null;
  userClioId: number | null;
  kind: string | null;
  lineType: string | null;
  date: string | null;
  quantity: number | null;
  price: number | null;
  subTotal: number | null;
  tax: number | null;
  secondaryTax: number | null;
  total: number | null;
  description: string | null;
  note: string | null;
  raw: unknown;
}

export interface UpsertClioAllocation {
  clioId: number;
  etag: string | null;
  date: string | null;
  amount: number | null;
  interest: boolean | null;
  voidedAt: string | null;
  paymentType: string | null;
  billClioId: number | null;
  matterClioId: number | null;
  parentClioId: number | null;
  parentType: string | null;
  isValid: boolean;
  raw: unknown;
}

export interface SyncStore {
  upsertUsers(ctx: SyncContext, rows: UpsertClioUser[]): Promise<number>;
  upsertMatters(ctx: SyncContext, rows: UpsertClioMatter[]): Promise<number>;
  upsertBills(ctx: SyncContext, rows: UpsertClioBill[]): Promise<number>;
  upsertLineItems(ctx: SyncContext, rows: UpsertClioLineItem[]): Promise<number>;
  upsertAllocations(
    ctx: SyncContext,
    rows: UpsertClioAllocation[],
  ): Promise<number>;
  ensureAttorneysFromUsers(ctx: SyncContext): Promise<number>;
  setCursor(
    ctx: SyncContext,
    resource: SyncResource,
    updatedSince: string,
  ): Promise<void>;
  updateSyncRun(
    syncRunId: string,
    patch: {
      status?: string;
      errorSummary?: string | null;
      stats?: Record<string, number>;
      finishedAt?: string;
    },
  ): Promise<void>;
}
