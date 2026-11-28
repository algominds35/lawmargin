/** Money amounts as decimal strings or numbers; engine normalizes to cents-safe math via Number with 2dp rounding. */
export type Money = number;

export type PartialPaymentMode =
  | "flag_unless_resolved"
  | "pro_rata_fee_cost"
  | "costs_first"
  | "fees_first";

export type FeeBasis = "line_item_service_and_fixed_fee";
export type CollectionBasis = "valid_allocations";

export interface CollectedFeesRule {
  type: "collected_fees_percent";
  /** Percent of collected legal fees credited to the attorney (e.g. 30 = 30%). */
  percent: number;
  /** Who receives the credit. Phase 1: originating attorney on the matter. */
  recipient: "originating_attorney";
  of: "collected_fees";
}

export interface PolicyRules {
  schema_version: 1;
  collection_basis: CollectionBasis;
  fee_basis: FeeBasis;
  exclude_trust_bills: boolean;
  exclude_interest_allocations: boolean;
  partial_payment: {
    mode: PartialPaymentMode;
    allowed_modes?: PartialPaymentMode[];
  };
  /** Include tax in compensation basis? V1 default false. */
  include_tax?: boolean;
  rules: CollectedFeesRule[];
}

export const DEFAULT_PHASE1_POLICY: PolicyRules = {
  schema_version: 1,
  collection_basis: "valid_allocations",
  fee_basis: "line_item_service_and_fixed_fee",
  exclude_trust_bills: true,
  exclude_interest_allocations: true,
  partial_payment: {
    mode: "flag_unless_resolved",
    allowed_modes: [
      "flag_unless_resolved",
      "pro_rata_fee_cost",
      "costs_first",
      "fees_first",
    ],
  },
  include_tax: false,
  rules: [
    {
      type: "collected_fees_percent",
      percent: 30,
      recipient: "originating_attorney",
      of: "collected_fees",
    },
  ],
};

export type LineItemKind = "Service" | "Expense" | "Product" | "FixedFee" | string;

export interface EngineLineItem {
  id: string;
  billId: string;
  matterId: string | null;
  clioUserId: string | null;
  kind: LineItemKind;
  total: Money;
  tax?: Money;
}

export interface EngineBill {
  id: string;
  clioId: number;
  matterId: string | null;
  kind: string | null;
  billType: string | null;
  state: string;
  total: Money;
  paid: Money;
  balance: Money;
}

export interface EngineAllocation {
  id: string;
  clioId: number;
  billId: string | null;
  matterId: string | null;
  date: string;
  amount: Money;
  interest: boolean;
  isValid: boolean;
  voidedAt: string | null;
}

export interface EngineMatter {
  id: string;
  clioId: number;
  originatingAttorneyId: string | null;
  displayNumber: string | null;
}

export interface EngineAttorney {
  id: string;
  displayName: string;
  clioUserId: string | null;
}

/** Optional manual/CSV resolution for an allocation's fee vs cost split. */
export interface AllocationResolution {
  allocationId: string;
  feeAmount: Money;
  costAmount: Money;
}

export interface EngineInput {
  policy: PolicyRules;
  periodStart: string;
  periodEnd: string;
  bills: EngineBill[];
  lineItems: EngineLineItem[];
  allocations: EngineAllocation[];
  matters: EngineMatter[];
  attorneys: EngineAttorney[];
  resolutions?: AllocationResolution[];
  engineVersion?: string;
}

export interface CreditLineResult {
  attorneyId: string | null;
  matterId: string | null;
  billId: string | null;
  allocationId: string | null;
  creditType: "collected_fees" | "other";
  basisType: "collected_fees";
  basisAmount: Money;
  ratePct: number;
  creditAmount: Money;
  currency: "USD";
  needsReview: boolean;
  reviewReason: string | null;
  explanation: Record<string, unknown>;
}

export interface ReviewItem {
  allocationId: string | null;
  billId: string | null;
  reason: string;
  status: "open";
}

export interface EngineResult {
  engineVersion: string;
  lines: CreditLineResult[];
  reviewItems: ReviewItem[];
  totals: {
    collectedFeeBasis: Money;
    creditTotal: Money;
    flaggedAllocationCount: number;
  };
}
