"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function SyncPanel({
  organizationId,
  connectionId,
}: {
  organizationId: string;
  connectionId: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runSync() {
    if (!connectionId) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_id: organizationId,
          connection_id: connectionId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Sync failed");
      setResult(JSON.stringify(json.stats, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button disabled={!connectionId || loading} onClick={runSync}>
        {loading ? "Syncing…" : "Start sync"}
      </Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <pre className="overflow-auto rounded-md bg-slate-900 p-4 text-xs text-slate-100">
          {result}
        </pre>
      )}
    </div>
  );
}
