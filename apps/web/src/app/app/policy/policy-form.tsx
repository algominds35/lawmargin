"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PolicyForm({
  organizationId,
  policyId,
  initialName,
  initialPercent,
  initialStatus,
}: {
  organizationId: string;
  policyId: string | null;
  initialName: string;
  initialPercent: number;
  initialStatus: "draft" | "active";
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [percent, setPercent] = useState(String(initialPercent));
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/policies", {
        method: policyId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          policyId
            ? {
                id: policyId,
                name,
                percent: Number(percent),
                status,
              }
            : {
                organization_id: organizationId,
                name,
                percent: Number(percent),
                status,
              },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="pct">Collected fees % (originating attorney)</Label>
        <Input
          id="pct"
          type="number"
          min={0}
          max={100}
          step="0.01"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="status">Status</Label>
        <select
          id="status"
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm"
          value={status}
          onChange={(e) => setStatus(e.target.value as "draft" | "active")}
        >
          <option value="draft">draft</option>
          <option value="active">active</option>
        </select>
      </div>
      <p className="text-xs text-slate-500">
        Partial payment mode is locked to flag_unless_resolved for Phase 1.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : "Save policy"}
      </Button>
    </form>
  );
}
