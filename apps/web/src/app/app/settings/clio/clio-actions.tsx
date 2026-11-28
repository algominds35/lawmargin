"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ClioActions({
  organizationId,
  connectionId,
  status,
}: {
  organizationId: string;
  connectionId: string | null;
  status: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const connected = status === "connected";

  async function disconnect() {
    if (!connectionId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/clio/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id: connectionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Disconnect failed");
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-3 pt-2">
      <a href={`/api/clio/connect?organization_id=${organizationId}`}>
        <Button type="button">{connected ? "Reconnect Clio" : "Connect Clio"}</Button>
      </a>
      {connected && connectionId && (
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={disconnect}
        >
          Disconnect
        </Button>
      )}
      {error && <p className="w-full text-sm text-red-600">{error}</p>}
    </div>
  );
}
