"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { FormSection, TextInput } from "@/components/ui/form-controls";
import {
  changePassword,
  listSessions,
  revokeOtherSessions,
  revokeSession,
  signOut,
  updateUser,
  useSession,
} from "@/lib/auth/client";
import { useUiStore } from "@/lib/stores/ui-store";

interface SessionItem {
  id: string;
  token: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  expiresAt?: string | Date;
}

export default function AccountPage() {
  const router = useRouter();
  const { data: sessionData } = useSession();
  const pushToast = useUiStore((s) => s.pushToast);
  const [name, setName] = React.useState("");
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [sessions, setSessions] = React.useState<SessionItem[]>([]);

  const loadSessions = React.useCallback(async () => {
    try {
      const res = await listSessions();
      if (Array.isArray(res.data)) {
        setSessions(res.data as SessionItem[]);
      }
    } catch {
      // Ignore silent session list error when unauthenticated
    }
  }, []);

  React.useEffect(() => {
    if (sessionData?.user?.name) setName(sessionData.user.name);
    if (sessionData?.user) loadSessions();
  }, [sessionData?.user, loadSessions]);

  const onUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await updateUser({ name: name.trim() });
    if (res.error) {
      pushToast({ title: "Profile update failed", description: res.error.message, variant: "error" });
      return;
    }
    pushToast({ title: "Profile updated", variant: "success" });
    router.refresh();
  };

  const onChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
    if (res.error) {
      pushToast({ title: "Password change failed", description: res.error.message, variant: "error" });
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    pushToast({ title: "Password changed", description: "Other active sessions were revoked.", variant: "success" });
    loadSessions();
  };

  const onSignOut = async () => {
    await signOut();
    router.push("/login");
    router.refresh();
  };

  const onRevokeOne = async (token: string) => {
    const res = await revokeSession({ token });
    if (res.error) {
      pushToast({ title: "Revocation failed", description: res.error.message, variant: "error" });
      return;
    }
    pushToast({ title: "Session revoked", variant: "info" });
    loadSessions();
  };

  const onRevokeOthers = async () => {
    const res = await revokeOtherSessions();
    if (res.error) {
      pushToast({ title: "Revocation failed", description: res.error.message, variant: "error" });
      return;
    }
    pushToast({ title: "Other sessions revoked", variant: "success" });
    loadSessions();
  };

  if (!sessionData?.user) {
    return (
      <PageContainer title="Account & Security" description="Manage your profile, password, and active sessions.">
        <FormSection title="Not signed in" description="Sign in to manage your personal account and security settings.">
          <div className="flex gap-2">
            <Link href="/login">
              <Button>Sign In</Button>
            </Link>
            <Link href="/register">
              <Button variant="secondary">Create Account</Button>
            </Link>
          </div>
        </FormSection>
      </PageContainer>
    );
  }

  const currentToken = sessionData.session?.token;

  return (
    <PageContainer
      title="Account & Security"
      description={`Signed in as ${sessionData.user.email}`}
      actions={
        <Button variant="outline" size="sm" onClick={onSignOut}>
          Sign Out
        </Button>
      }
    >
      <div className="space-y-5">
        <form onSubmit={onUpdateProfile}>
          <FormSection title="Profile" description="Update your display name.">
            <TextInput label="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <TextInput label="Email" value={sessionData.user.email} disabled />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" size="sm">
                Save Profile
              </Button>
            </div>
          </FormSection>
        </form>

        <form onSubmit={onChangePassword}>
          <FormSection
            title="Change Password"
            description="Changing your password automatically revokes all other active sessions."
          >
            <TextInput
              label="Current Password"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <TextInput
              label="New Password (10+ chars)"
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" size="sm">
                Update Password
              </Button>
            </div>
          </FormSection>
        </form>

        <FormSection
          title="Active Sessions"
          description="Inspect and revoke active login sessions for this account."
        >
          <div className="md:col-span-2 space-y-2">
            {sessions.map((s) => {
              const isCurrent = currentToken && s.token === currentToken;
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                >
                  <div>
                    <div className="font-medium">
                      {isCurrent ? "Current session" : "Active session"}
                      {s.ipAddress ? ` · ${s.ipAddress}` : ""}
                    </div>
                    <div className="text-[var(--text-secondary)]">
                      {s.userAgent ? s.userAgent.slice(0, 80) : "Browser session"}
                    </div>
                  </div>
                  {!isCurrent && (
                    <Button variant="outline" size="sm" onClick={() => onRevokeOne(s.token)}>
                      Revoke
                    </Button>
                  )}
                </div>
              );
            })}
            <div className="flex justify-end pt-1">
              <Button type="button" variant="secondary" size="sm" onClick={onRevokeOthers}>
                Revoke All Other Sessions
              </Button>
            </div>
          </div>
        </FormSection>
      </div>
    </PageContainer>
  );
}
