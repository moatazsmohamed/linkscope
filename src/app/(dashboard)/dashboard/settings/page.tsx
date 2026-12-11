"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import { formatRelative } from "@/lib/format";

type Profile = {
  id: string;
  email: string;
  name: string | null;
  timezone: string;
  counts: { links: number; clicks: number };
};
type SessionRow = {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

export default function SettingsPage() {
  const { toast } = useToast();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [me, list] = await Promise.all([
        api<Profile>("/api/v1/me"),
        api<SessionRow[]>("/api/v1/me/sessions"),
      ]);
      setProfile(me);
      setName(me.name ?? "");
      setTimezone(me.timezone);
      setSessions(list);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/v1/me", { method: "PATCH", body: JSON.stringify({ name, timezone }) });
      toast("Profile saved", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/v1/me/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      toast("Password updated. Other devices signed out.", "success");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function signOutEverywhere() {
    try {
      await api("/api/v1/me/sessions", { method: "DELETE" });
      toast("All sessions revoked", "success");
      window.location.href = "/login";
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted">Profile, password and active sessions.</p>
      </div>

      <form onSubmit={saveProfile} className="card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Profile</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="name">
              Name
            </label>
            <input
              id="name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="timezone">
              Timezone
            </label>
            <input
              id="timezone"
              className="input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="Africa/Cairo"
            />
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email
            </label>
            <input id="email" className="input" value={profile?.email ?? ""} disabled />
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs text-muted">
            {profile ? `${profile.counts.links} links · ${profile.counts.clicks} clicks` : ""}
          </p>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save profile
          </button>
        </div>
      </form>

      <form onSubmit={changePassword} className="card p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Password</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="current">
              Current password
            </label>
            <input
              id="current"
              className="input"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="next">
              New password
            </label>
            <input
              id="next"
              className="input"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Update password
          </button>
        </div>
      </form>

      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Sessions</h2>
          <button type="button" className="btn btn-danger" onClick={signOutEverywhere}>
            Sign out everywhere
          </button>
        </div>
        <ul className="mt-4 space-y-2 text-sm">
          {sessions.map((session) => (
            <li key={session.id} className="flex items-center justify-between gap-3">
              <span className="truncate text-muted">
                {(session.userAgent ?? "Unknown device").slice(0, 70)}
                {session.current ? " · this device" : ""}
              </span>
              <span className="shrink-0 text-xs text-muted">
                {formatRelative(session.lastSeenAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
