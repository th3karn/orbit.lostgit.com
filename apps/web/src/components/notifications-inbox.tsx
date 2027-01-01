"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

interface NotificationItem {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly body: string;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export function NotificationsInbox({
  initialItems,
}: {
  readonly initialItems: readonly NotificationItem[];
}) {
  const router = useRouter();
  const [items, setItems] = React.useState<readonly NotificationItem[]>(initialItems);
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const unreadCount = items.filter((n) => !n.readAt).length;
  const visible = filter === "unread" ? items.filter((n) => !n.readAt) : items;

  async function markRead(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const resp = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!resp.ok) {
        setError("Failed to mark notification as read.");
        return;
      }
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: nowIso } : n)));
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    const unread = items.filter((n) => !n.readAt);
    for (const item of unread) {
      await markRead(item.id);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
          <CardTitle className="text-base">Inbox</CardTitle>
          <Badge variant={unreadCount > 0 ? "warning" : "neutral"}>{unreadCount} unread</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={filter === "all" ? "secondary" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All
          </Button>
          <Button
            type="button"
            variant={filter === "unread" ? "secondary" : "outline"}
            size="sm"
            onClick={() => setFilter("unread")}
          >
            Unread
          </Button>
          {unreadCount > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void markAllRead()}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {error ? (
          <p role="alert" className="text-xs text-[var(--orbit-error)]">
            {error}
          </p>
        ) : null}
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--orbit-fg-muted)]">
            {filter === "unread" ? "No unread notifications." : "No notifications yet."}
          </p>
        ) : (
          <div className="divide-y divide-[var(--orbit-border)]">
            {visible.map((n) => (
              <div key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{n.title}</span>
                    <Badge variant="neutral">{n.category}</Badge>
                    {!n.readAt ? <Badge variant="warning">Unread</Badge> : null}
                  </div>
                  <p className="text-xs text-[var(--orbit-fg-muted)]">{n.body}</p>
                  <p className="font-mono text-[11px] text-[var(--orbit-fg-muted)]">
                    {n.createdAt.slice(0, 16).replace("T", " ")} UTC
                  </p>
                </div>
                {!n.readAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId === n.id}
                    onClick={() => void markRead(n.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark read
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
