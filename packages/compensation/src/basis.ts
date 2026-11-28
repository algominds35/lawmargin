import { roundMoney, sumMoney } from "./money";
import type { EngineBill, EngineLineItem, PolicyRules } from "./types";

const FEE_KINDS = new Set(["Service", "FixedFee"]);

export interface BillBasis {
  billId: string;
  feesInvoiced: number;
  costsInvoiced: number;
  taxInvoiced: number;
  isFeesOnly: boolean;
  isTrust: boolean;
}

export function isTrustBill(bill: EngineBill): boolean {
  const t = (bill.billType ?? bill.kind ?? "").toLowerCase();
  return t === "trust";
}

export function isExcludedBillState(state: string): boolean {
  const s = state.toLowerCase();
  return s === "draft" || s === "void" || s === "deleted";
}

export function buildBillBasis(
  bill: EngineBill,
  lineItems: EngineLineItem[],
  policy: PolicyRules,
): BillBasis {
  const lines = lineItems.filter((li) => li.billId === bill.id);
  const feesInvoiced = sumMoney(
    lines.filter((li) => FEE_KINDS.has(li.kind)).map((li) => li.total),
  );
  const costsInvoiced = sumMoney(
    lines.filter((li) => li.kind === "Expense").map((li) => li.total),
  );
  const taxInvoiced = sumMoney(lines.map((li) => li.tax ?? 0));
  const isFeesOnly =
    costsInvoiced === 0 && (policy.include_tax ? true : taxInvoiced === 0 || !policy.include_tax);

  // Fees-only means no cost lines; tax alone does not force review when include_tax is false
  // (tax is excluded from basis, not mixed into fee/cost split).
  const hasCostLines = costsInvoiced > 0;

  return {
    billId: bill.id,
    feesInvoiced,
    costsInvoiced,
    taxInvoiced,
    isFeesOnly: !hasCostLines,
    isTrust: isTrustBill(bill),
  };
}

export function billIsFullyCollected(bill: EngineBill): boolean {
  return nearlyZero(bill.balance) || bill.state.toLowerCase() === "paid";
}

function nearlyZero(n: number, tolerance = 0.01): boolean {
  return Math.abs(n) <= tolerance;
}

export function resolveFeePortionOfAllocation(args: {
  allocationAmount: number;
  basis: BillBasis;
  bill: EngineBill;
  mode: PolicyRules["partial_payment"]["mode"];
  resolutionFeeAmount?: number;
}): { feePortion: number; needsReview: boolean; reason: string | null } {
  const { allocationAmount, basis, bill, mode, resolutionFeeAmount } = args;

  if (resolutionFeeAmount !== undefined) {
    return {
      feePortion: roundMoney(resolutionFeeAmount),
      needsReview: false,
      reason: null,
    };
  }

  if (basis.isFeesOnly) {
    return {
      feePortion: roundMoney(allocationAmount),
      needsReview: false,
      reason: null,
    };
  }

  const fullyCollected = billIsFullyCollected(bill);
  const denom = basis.feesInvoiced + basis.costsInvoiced;

  if (mode === "pro_rata_fee_cost" && fullyCollected && denom > 0) {
    return {
      feePortion: roundMoney(allocationAmount * (basis.feesInvoiced / denom)),
      needsReview: false,
      reason: null,
    };
  }

  if (mode === "costs_first" && denom > 0) {
    // Waterfall: costs absorb collections first; remainder is fees.
    // For a single allocation without ordering context, approximate against bill paid.
    const costsRemaining = Math.max(0, basis.costsInvoiced);
    const afterCosts = Math.max(0, allocationAmount - costsRemaining);
    return {
      feePortion: roundMoney(Math.min(afterCosts, basis.feesInvoiced)),
      needsReview: false,
      reason: null,
    };
  }

  if (mode === "fees_first" && denom > 0) {
    return {
      feePortion: roundMoney(Math.min(allocationAmount, basis.feesInvoiced)),
      needsReview: false,
      reason: null,
    };
  }

  // Default / flag_unless_resolved for mixed partial (or mixed without opted-in mode)
  return {
    feePortion: 0,
    needsReview: true,
    reason: "partial_payment_unallocated_fee_cost",
  };
}
