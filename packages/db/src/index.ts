/** Database types + helpers for LawMargin multi-tenant schema. */

export type OrgRole =
  | "owner"
  | "admin"
  | "billing_manager"
  | "attorney"
  | "viewer";

export type ClioConnectionStatus =
  | "connected"
  | "needs_reauth"
  | "revoked"
  | "error";

export type SyncRunStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "partial";

export type PolicyStatus = "draft" | "active" | "retired";

export type CalculationRunStatus =
  | "draft"
  | "in_review"
  | "approved"
  | "void"
  | "superseded";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  created_at: string;
  updated_at: string;
}
