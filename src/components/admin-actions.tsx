"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

export function UserAction({ userId, status }: { userId: string; status: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const suspended = status === "SUSPENDED";

  async function toggle() {
    setBusy(true);
    try {
      await api(`/api/v1/admin/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: suspended ? "ACTIVE" : "SUSPENDED" }),
      });
      toast(suspended ? "User restored" : "User suspended", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={suspended ? "btn btn-ghost" : "btn btn-danger"}
      onClick={toggle}
      disabled={busy}
    >
      {suspended ? "Restore" : "Suspend"}
    </button>
  );
}

export function ReportAction({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function settle(status: "RESOLVED" | "DISMISSED") {
    setBusy(true);
    try {
      await api(`/api/v1/admin/reports/${reportId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast(`Report ${status.toLowerCase()}`, "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex gap-2">
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => settle("RESOLVED")}
        disabled={busy}
      >
        Resolve
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => settle("DISMISSED")}
        disabled={busy}
      >
        Dismiss
      </button>
    </div>
  );
}

export function BlockLinkAction({ linkId }: { linkId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  async function block() {
    const reason = window.prompt("Why is this link being blocked?");
    if (!reason) return;
    setBusy(true);
    try {
      await api(`/api/v1/admin/links/${linkId}/block`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      toast("Link blocked", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn btn-danger" onClick={block} disabled={busy}>
      Block
    </button>
  );
}
