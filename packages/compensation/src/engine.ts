import { buildBillBasis, isExcludedBillState, resolveFeePortionOfAllocation } from "./basis";
import { roundMoney, sumMoney } from "./money";
import type {
  CreditLineResult,
  EngineInput,
  EngineResult,
  ReviewItem,
} from "./types";

export const ENGINE_VERSION = "0.1.0";

function inPeriod(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

/**
 * Pure compensation calculator for Phase 1:
 * % of collected legal fees → originating attorney, with flag_unless_resolved partial pays.
 */
export function calculateCompensation(input: EngineInput): EngineResult {
  const engineVersion = input.engineVersion ?? ENGINE_VERSION;
  const policy = input.policy;
  const resolutions = new Map(
    (input.resolutions ?? []).map((r) => [r.allocationId, r]),
  );
  const billById = new Map(input.bills.map((b) => [b.id, b]));
  const matterById = new Map(input.matters.map((m) => [m.id, m]));
  const attorneyByClioUserId = new Map(
    input.attorneys
      .filter((a) => a.clioUserId)
      .map((a) => [a.clioUserId as string, a]),
  );
  const attorneyById = new Map(input.attorneys.map((a) => [a.id, a]));

  const rule = policy.rules.find((r) => r.type === "collected_fees_percent");
  if (!rule) {
    return {
      engineVersion,
      lines: [],
      reviewItems: [
        {
          allocationId: null,
          billId: null,
          reason: "no_collected_fees_percent_rule",
          status: "open",
        },
      ],
      totals: { collectedFeeBasis: 0, creditTotal: 0, flaggedAllocationCount: 0 },
    };
  }

  const lines: CreditLineResult[] = [];
  const reviewItems: ReviewItem[] = [];
  let collectedFeeBasisTotal = 0;

  const allocations = input.allocations.filter((a) => {
    if (!a.isValid || a.voidedAt) return false;
    if (policy.exclude_interest_allocations && a.interest) return false;
    if (!inPeriod(a.date, input.periodStart, input.periodEnd)) return false;
    return true;
  });

  for (const allocation of allocations) {
    if (!allocation.billId) {
      reviewItems.push({
        allocationId: allocation.id,
        billId: null,
        reason: "allocation_missing_bill",
        status: "open",
      });
      continue;
    }

    const bill = billById.get(allocation.billId);
    if (!bill || isExcludedBillState(bill.state)) continue;

    const basis = buildBillBasis(bill, input.lineItems, policy);
    if (policy.exclude_trust_bills && basis.isTrust) continue;

    const resolution = resolutions.get(allocation.id);
    const { feePortion, needsReview, reason } = resolveFeePortionOfAllocation({
      allocationAmount: allocation.amount,
      basis,
      bill,
      mode: policy.partial_payment.mode,
      resolutionFeeAmount: resolution?.feeAmount,
    });

    if (needsReview) {
      reviewItems.push({
        allocationId: allocation.id,
        billId: bill.id,
        reason: reason ?? "partial_payment_unallocated_fee_cost",
        status: "open",
      });
      lines.push({
        attorneyId: null,
        matterId: bill.matterId ?? allocation.matterId,
        billId: bill.id,
        allocationId: allocation.id,
        creditType: "collected_fees",
        basisType: "collected_fees",
        basisAmount: 0,
        ratePct: rule.percent,
        creditAmount: 0,
        currency: "USD",
        needsReview: true,
        reviewReason: reason,
        explanation: {
          formula: "collected_fees_percent",
          allocationAmount: allocation.amount,
          feesInvoiced: basis.feesInvoiced,
          costsInvoiced: basis.costsInvoiced,
          mode: policy.partial_payment.mode,
          flagged: true,
        },
      });
      continue;
    }

    collectedFeeBasisTotal = roundMoney(collectedFeeBasisTotal + feePortion);

    const matterId = bill.matterId ?? allocation.matterId;
    const matter = matterId ? matterById.get(matterId) : undefined;
    let attorneyId: string | null = null;

    if (matter?.originatingAttorneyId) {
      // originatingAttorneyId is clio_users uuid in our schema; map via attorneys.clio_user_id
      attorneyId =
        attorneyByClioUserId.get(matter.originatingAttorneyId)?.id ??
        (attorneyById.has(matter.originatingAttorneyId)
          ? matter.originatingAttorneyId
          : null);
    }

    if (!attorneyId) {
      reviewItems.push({
        allocationId: allocation.id,
        billId: bill.id,
        reason: "missing_originating_attorney",
        status: "open",
      });
      lines.push({
        attorneyId: null,
        matterId: matterId ?? null,
        billId: bill.id,
        allocationId: allocation.id,
        creditType: "collected_fees",
        basisType: "collected_fees",
        basisAmount: feePortion,
        ratePct: rule.percent,
        creditAmount: 0,
        currency: "USD",
        needsReview: true,
        reviewReason: "missing_originating_attorney",
        explanation: {
          formula: "collected_fees_percent",
          feePortion,
          flagged: true,
        },
      });
      continue;
    }

    const creditAmount = roundMoney(feePortion * (rule.percent / 100));
    lines.push({
      attorneyId,
      matterId: matterId ?? null,
      billId: bill.id,
      allocationId: allocation.id,
      creditType: "collected_fees",
      basisType: "collected_fees",
      basisAmount: feePortion,
      ratePct: rule.percent,
      creditAmount,
      currency: "USD",
      needsReview: false,
      reviewReason: null,
      explanation: {
        formula: "collected_fees_percent",
        allocationAmount: allocation.amount,
        feePortion,
        percent: rule.percent,
        recipient: rule.recipient,
        clioBillId: bill.clioId,
        clioAllocationId: allocation.clioId,
        matterClioId: matter?.clioId ?? null,
      },
    });
  }

  return {
    engineVersion,
    lines,
    reviewItems,
    totals: {
      collectedFeeBasis: collectedFeeBasisTotal,
      creditTotal: sumMoney(lines.map((l) => l.creditAmount)),
      flaggedAllocationCount: reviewItems.length,
    },
  };
}
