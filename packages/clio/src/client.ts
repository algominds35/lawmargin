import { CLIO_US_API_BASE } from "./oauth";
import { RateLimiter, withRetryOn429 } from "./rate-limit";

export interface ClioPageMeta {
  paging?: {
    next?: string | null;
    previous?: string | null;
  };
}

export interface ClioListResponse<T> {
  data: T[];
  meta?: ClioPageMeta;
}

export interface ClioClientOptions {
  accessToken: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
  rateLimiter?: RateLimiter;
}

/**
 * Read-only Clio Manage API v4 client.
 * Always pass explicit `fields=`. Uses cursor pagination via meta.paging.next.
 */
export class ClioClient {
  private readonly accessToken: string;
  private readonly apiBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly rateLimiter: RateLimiter;

  constructor(opts: ClioClientOptions) {
    this.accessToken = opts.accessToken;
    this.apiBase = opts.apiBase ?? CLIO_US_API_BASE;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.rateLimiter = opts.rateLimiter ?? new RateLimiter();
  }

  async getJson<T>(
    path: string,
    query: Record<string, string | undefined> = {},
  ): Promise<T> {
    await this.rateLimiter.waitTurn();
    const url = new URL(
      path.startsWith("http") ? path : `${this.apiBase}${path}`,
    );
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined) url.searchParams.set(k, v);
    }

    return withRetryOn429(
      () =>
        this.fetchImpl(url.toString(), {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            Accept: "application/json",
          },
        }),
      (res) => res.json() as Promise<T>,
    );
  }

  /** Cursor-paginate a list endpoint. Follows absolute or relative next URLs. */
  async *paginate<T>(
    path: string,
    fields: string,
    extraQuery: Record<string, string | undefined> = {},
  ): AsyncGenerator<T[], void, unknown> {
    let next: string | null = null;
    let first = true;

    while (first || next) {
      first = false;
      let page: ClioListResponse<T>;
      if (next) {
        page = await this.getJson<ClioListResponse<T>>(next);
      } else {
        page = await this.getJson<ClioListResponse<T>>(path, {
          fields,
          order: "id(asc)",
          limit: "200",
          ...extraQuery,
        });
      }
      yield page.data ?? [];
      next = page.meta?.paging?.next ?? null;
    }
  }

  async whoAmI(fields = "id,name,email,account{id,name}"): Promise<{
    data: {
      id: number;
      name?: string;
      email?: string;
      account?: { id: number; name?: string };
    };
  }> {
    return this.getJson("/users/who_am_i.json", { fields });
  }
}

/** Explicit field sets for Phase 1 sync (never invent fields). */
export const CLIO_FIELDS = {
  users:
    "id,etag,name,first_name,last_name,email,enabled,subscription_type,roles,updated_at",
  matters:
    "id,etag,display_number,description,status,billable,billing_method,open_date,close_date,updated_at,originating_attorney{id,name},responsible_attorney{id,name},attorney_allocation,user_allocations",
  bills:
    "id,etag,number,issued_at,due_at,paid_at,state,kind,type,total,sub_total,services_sub_total,paid,balance,pending,due,credits_issued,total_tax,updated_at,matters{id},user{id}",
  line_items:
    "id,etag,type,kind,date,quantity,price,sub_total,tax,secondary_tax,total,description,note,updated_at,bill{id},matter{id},user{id},activity{id}",
  allocations:
    "id,etag,date,amount,interest,voided_at,payment_type,description,updated_at,bill{id},matter{id},parent",
} as const;
