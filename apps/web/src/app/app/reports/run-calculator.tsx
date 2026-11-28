"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function RunCalculator({
  organizationId,
  policyId,
}: {
  organizationId: string;
  policyId: string | null;
}) {
  const router = useRouter();
  const year = new Date().getFullYear();
  const [start, setStart] = useState(`${year}-01-01`);
  const [end, setEnd] = useState(`${year}-12-31`);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!policyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/calculations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_id: organizationId,
          policy_id: policyId,
          period_start: start,
          period_end: end,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Calculation failed");
      router.push(`/app/reports/${json.run_id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={run} className="grid gap-4 md:grid-cols-3">
      <div className="space-y-2">
        <Label htmlFor="start">Period start</Label>
        <Input
          id="start"
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="end">Period end</Label>
        <Input
          id="end"
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={!policyId || loading}>
          {loading ? "Calculating…" : "Calculate draft"}
        </Button>
      </div>
      {error && <p className="text-sm text-red-600 md:col-span-3">{error}</p>}
    </form>
  );
}
