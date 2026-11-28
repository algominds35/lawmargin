import type {
  UpsertClioAllocation,
  UpsertClioBill,
  UpsertClioLineItem,
  UpsertClioMatter,
  UpsertClioUser,
} from "./types";

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return String(v);
}

function bool(v: unknown): boolean | null {
  if (v === null || v === undefined) return null;
  return Boolean(v);
}

export function mapClioUser(raw: Record<string, unknown>): UpsertClioUser {
  return {
    clioId: Number(raw.id),
    etag: str(raw.etag),
    name: str(raw.name),
    email: str(raw.email),
    enabled: bool(raw.enabled),
    subscriptionType: str(raw.subscription_type),
    roles: Array.isArray(raw.roles) ? (raw.roles as string[]) : null,
    raw,
  };
}

export function mapClioMatter(raw: Record<string, unknown>): UpsertClioMatter {
  const originating = raw.originating_attorney as
    | { id?: number }
    | null
    | undefined;
  const responsible = raw.responsible_attorney as
    | { id?: number }
    | null
    | undefined;
  return {
    clioId: Number(raw.id),
    etag: str(raw.etag),
    displayNumber: str(raw.display_number),
    description: str(raw.description),
    status: str(raw.status),
    billingMethod: str(raw.billing_method),
    billable: bool(raw.billable),
    openDate: str(raw.open_date),
    closeDate: str(raw.close_date),
    originatingClioUserClioId: originating?.id ?? null,
    responsibleClioUserClioId: responsible?.id ?? null,
    clioAttorneyAllocation: raw.attorney_allocation ?? null,
    clioUserAllocations: raw.user_allocations ?? null,
    raw,
  };
}

export function mapClioBill(raw: Record<string, unknown>): UpsertClioBill {
  const matters = raw.matters as Array<{ id?: number }> | null | undefined;
  const primaryMatterClioId =
    Array.isArray(matters) && matters[0]?.id != null ? matters[0].id : null;
  return {
    clioId: Number(raw.id),
    etag: str(raw.etag),
    number: str(raw.number),
    issuedAt: str(raw.issued_at),
    dueAt: str(raw.due_at),
    paidAt: str(raw.paid_at),
    state: str(raw.state),
    kind: str(raw.kind),
    billType: str(raw.type),
    total: num(raw.total),
    subTotal: num(raw.sub_total),
    servicesSubTotal: num(raw.services_sub_total),
    paid: num(raw.paid),
    balance: num(raw.balance),
    pending: num(raw.pending),
    due: num(raw.due),
    creditsIssued: num(raw.credits_issued),
    totalTax: num(raw.total_tax),
    primaryMatterClioId,
    raw,
  };
}

export function mapClioLineItem(
  raw: Record<string, unknown>,
): UpsertClioLineItem {
  const bill = raw.bill as { id?: number } | null | undefined;
  const matter = raw.matter as { id?: number } | null | undefined;
  const user = raw.user as { id?: number } | null | undefined;
  const activity = raw.activity as { id?: number } | null | undefined;
  return {
    clioId: Number(raw.id),
    etag: str(raw.etag),
    billClioId: bill?.id ?? null,
    matterClioId: matter?.id ?? null,
    activityClioId: activity?.id ?? null,
    userClioId: user?.id ?? null,
    kind: str(raw.kind),
    lineType: str(raw.type),
    date: str(raw.date),
    quantity: num(raw.quantity),
    price: num(raw.price),
    subTotal: num(raw.sub_total),
    tax: num(raw.tax),
    secondaryTax: num(raw.secondary_tax),
    total: num(raw.total),
    description: str(raw.description),
    note: str(raw.note),
    raw,
  };
}

export function mapClioAllocation(
  raw: Record<string, unknown>,
): UpsertClioAllocation {
  const bill = raw.bill as { id?: number } | null | undefined;
  const matter = raw.matter as { id?: number } | null | undefined;
  const parent = raw.parent as
    | { id?: number; type?: string }
    | null
    | undefined;
  const voidedAt = str(raw.voided_at);
  return {
    clioId: Number(raw.id),
    etag: str(raw.etag),
    date: str(raw.date),
    amount: num(raw.amount),
    interest: bool(raw.interest),
    voidedAt,
    paymentType: str(raw.payment_type),
    billClioId: bill?.id ?? null,
    matterClioId: matter?.id ?? null,
    parentClioId: parent?.id ?? null,
    parentType: parent?.type ? str(parent.type) : null,
    isValid: !voidedAt,
    raw,
  };
}
