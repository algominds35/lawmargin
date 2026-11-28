import { describe, expect, it } from "vitest";
import { calculateCompensation, DEFAULT_PHASE1_POLICY, type EngineInput } from "./index";

const attorney = {
  id: "att-1",
  displayName: "Alex Originator",
  clioUserId: "clu-1",
};

const matter = {
  id: "mat-1",
  clioId: 101,
  originatingAttorneyId: "clu-1",
  displayNumber: "2024-001",
};

function baseInput(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    policy: {
      ...DEFAULT_PHASE1_POLICY,
      rules: [
        {
          type: "collected_fees_percent",
          percent: 30,
          recipient: "originating_attorney",
          of: "collected_fees",
        },
      ],
    },
    periodStart: "2024-01-01",
    periodEnd: "2024-12-31",
    attorneys: [attorney],
    matters: [matter],
    bills: [],
    lineItems: [],
    allocations: [],
    ...overrides,
  };
}

describe("calculateCompensation", () => {
  it("credits % of collected fees for a fully paid fees-only bill", () => {
    const result = calculateCompensation(
      baseInput({
        bills: [
          {
            id: "bill-1",
            clioId: 1,
            matterId: "mat-1",
            kind: "revenue",
            billType: "revenue",
            state: "paid",
            total: 1000,
            paid: 1000,
            balance: 0,
          },
        ],
        lineItems: [
          {
            id: "li-1",
            billId: "bill-1",
            matterId: "mat-1",
            clioUserId: "clu-1",
            kind: "Service",
            total: 1000,
          },
        ],
        allocations: [
          {
            id: "alloc-1",
            clioId: 10,
            billId: "bill-1",
            matterId: "mat-1",
            date: "2024-06-15",
            amount: 1000,
            interest: false,
            isValid: true,
            voidedAt: null,
          },
        ],
      }),
    );

    expect(result.totals.creditTotal).toBe(300);
    expect(result.totals.flaggedAllocationCount).toBe(0);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]?.attorneyId).toBe("att-1");
    expect(result.lines[0]?.creditAmount).toBe(300);
    expect(result.lines[0]?.needsReview).toBe(false);
  });

  it("flags mixed partial payment under flag_unless_resolved (zero credit)", () => {
    const result = calculateCompensation(
      baseInput({
        bills: [
          {
            id: "bill-2",
            clioId: 2,
            matterId: "mat-1",
            kind: "revenue",
            billType: "revenue",
            state: "awaiting_payment",
            total: 1500,
            paid: 500,
            balance: 1000,
          },
        ],
        lineItems: [
          {
            id: "li-fee",
            billId: "bill-2",
            matterId: "mat-1",
            clioUserId: "clu-1",
            kind: "Service",
            total: 1000,
          },
          {
            id: "li-exp",
            billId: "bill-2",
            matterId: "mat-1",
            clioUserId: null,
            kind: "Expense",
            total: 500,
          },
        ],
        allocations: [
          {
            id: "alloc-2",
            clioId: 20,
            billId: "bill-2",
            matterId: "mat-1",
            date: "2024-07-01",
            amount: 500,
            interest: false,
            isValid: true,
            voidedAt: null,
          },
        ],
      }),
    );

    expect(result.totals.creditTotal).toBe(0);
    expect(result.reviewItems).toHaveLength(1);
    expect(result.reviewItems[0]?.reason).toBe(
      "partial_payment_unallocated_fee_cost",
    );
    expect(result.lines[0]?.needsReview).toBe(true);
    expect(result.lines[0]?.creditAmount).toBe(0);
  });

  it("excludes voided and interest allocations", () => {
    const result = calculateCompensation(
      baseInput({
        bills: [
          {
            id: "bill-3",
            clioId: 3,
            matterId: "mat-1",
            kind: "revenue",
            billType: "revenue",
            state: "paid",
            total: 200,
            paid: 200,
            balance: 0,
          },
        ],
        lineItems: [
          {
            id: "li-3",
            billId: "bill-3",
            matterId: "mat-1",
            clioUserId: "clu-1",
            kind: "Service",
            total: 200,
          },
        ],
        allocations: [
          {
            id: "alloc-void",
            clioId: 30,
            billId: "bill-3",
            matterId: "mat-1",
            date: "2024-08-01",
            amount: 200,
            interest: false,
            isValid: false,
            voidedAt: "2024-08-02T00:00:00Z",
          },
          {
            id: "alloc-int",
            clioId: 31,
            billId: "bill-3",
            matterId: "mat-1",
            date: "2024-08-03",
            amount: 10,
            interest: true,
            isValid: true,
            voidedAt: null,
          },
        ],
      }),
    );

    expect(result.lines).toHaveLength(0);
    expect(result.totals.creditTotal).toBe(0);
  });

  it("uses manual resolution for mixed partial payment", () => {
    const result = calculateCompensation(
      baseInput({
        bills: [
          {
            id: "bill-4",
            clioId: 4,
            matterId: "mat-1",
            kind: "revenue",
            billType: "revenue",
            state: "awaiting_payment",
            total: 1500,
            paid: 500,
            balance: 1000,
          },
        ],
        lineItems: [
          {
            id: "li-f",
            billId: "bill-4",
            matterId: "mat-1",
            clioUserId: "clu-1",
            kind: "Service",
            total: 1000,
          },
          {
            id: "li-c",
            billId: "bill-4",
            matterId: "mat-1",
            clioUserId: null,
            kind: "Expense",
            total: 500,
          },
        ],
        allocations: [
          {
            id: "alloc-4",
            clioId: 40,
            billId: "bill-4",
            matterId: "mat-1",
            date: "2024-09-01",
            amount: 500,
            interest: false,
            isValid: true,
            voidedAt: null,
          },
        ],
        resolutions: [
          { allocationId: "alloc-4", feeAmount: 400, costAmount: 100 },
        ],
      }),
    );

    expect(result.totals.creditTotal).toBe(120); // 30% of 400
    expect(result.reviewItems).toHaveLength(0);
  });
});
