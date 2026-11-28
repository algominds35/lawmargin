import { describe, expect, it } from "vitest";
import { mapClioAllocation, mapClioBill, mapClioLineItem } from "./mappers";

describe("sync mappers", () => {
  it("maps bill money fields without inventing expenses_sub_total", () => {
    const bill = mapClioBill({
      id: 9,
      etag: "e",
      number: "INV-1",
      state: "paid",
      type: "revenue",
      kind: "revenue",
      total: "1100.00",
      paid: "1100.00",
      balance: "0",
      services_sub_total: "1000.00",
      matters: [{ id: 42 }],
    });
    expect(bill.clioId).toBe(9);
    expect(bill.total).toBe(1100);
    expect(bill.primaryMatterClioId).toBe(42);
    expect(bill.billType).toBe("revenue");
  });

  it("maps line item kind for fee vs cost", () => {
    const li = mapClioLineItem({
      id: 1,
      kind: "Expense",
      type: "ActivityLineItem",
      total: 50,
      bill: { id: 9 },
      matter: { id: 42 },
      user: null,
    });
    expect(li.kind).toBe("Expense");
    expect(li.billClioId).toBe(9);
  });

  it("marks voided allocations invalid", () => {
    const a = mapClioAllocation({
      id: 3,
      amount: 100,
      interest: false,
      voided_at: "2024-01-02T00:00:00Z",
      bill: { id: 9 },
    });
    expect(a.isValid).toBe(false);
  });
});
