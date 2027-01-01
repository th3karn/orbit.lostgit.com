"use client";

import * as React from "react";
import { Laptop, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

interface DeviceItem {
  readonly id: string;
  readonly name: string;
  readonly deviceType: string;
  readonly platform: string;
  readonly appVersion: string;
  readonly status: string;
  readonly lastSeenAt: string;
  readonly revokedAt: string | null;
}

export function DevicesManager({
  initialDevices,
}: {
  readonly initialDevices: readonly DeviceItem[];
}) {
  const [devices, setDevices] = React.useState<readonly DeviceItem[]>(initialDevices);
  const [error, setError] = React.useState<string | null>(null);

  async function revokeDevice(id: string) {
    setError(null);
    const resp = await fetch(`/api/v1/devices?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!resp.ok) {
      setError("Failed to revoke device.");
      return;
    }
    const nowIso = new Date().toISOString();
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "REVOKED", revokedAt: nowIso } : d)),
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Laptop className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
          <CardTitle className="text-base">Linked Devices ({devices.length})</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <p role="alert" className="text-xs text-[var(--orbit-error)]">
            {error}
          </p>
        ) : null}
        {devices.length === 0 ? (
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            No Desktop or CLI devices are linked to your account.
          </p>
        ) : (
          <div className="divide-y divide-[var(--orbit-border)]">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{d.name}</span>
                    <Badge variant="neutral">{d.deviceType}</Badge>
                    <Badge variant="neutral">{d.platform}</Badge>
                    <Badge variant={d.status === "ACTIVE" ? "success" : "error"}>{d.status}</Badge>
                  </div>
                  <p className="text-[var(--orbit-fg-muted)]">
                    v{d.appVersion} · Last seen {d.lastSeenAt.slice(0, 16).replace("T", " ")} UTC
                  </p>
                </div>
                {d.status === "ACTIVE" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void revokeDevice(d.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
