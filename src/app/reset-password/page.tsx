"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { ErrorState, SuccessState } from "@/components/ui/states";
import { resetPassword } from "@/lib/auth/client";

export default function ResetPasswordPage() {
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!token) {
      setError("Missing password reset token in URL.");
      return;
    }
    if (newPassword.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await resetPassword({ newPassword, token });
      if (res.error) {
        setError(res.error.message ?? "Invalid or expired reset token.");
        return;
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach authentication server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[75dvh] max-w-md items-center justify-center py-8">
      <Card className="w-full">
        <CardHeader>
          <div className="space-y-1">
            <CardTitle className="text-lg">Set a new password</CardTitle>
            <CardDescription>Choose a strong password (10+ characters). All other sessions will be revoked.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {done ? (
            <div className="space-y-4">
              <SuccessState title="Password updated" message="You can now sign in with your new password." />
              <Link href="/login">
                <Button className="w-full">Go to Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              {error && <ErrorState message={error} />}
              <TextInput
                label="New password"
                type="password"
                required
                autoComplete="new-password"
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <TextInput
                label="Confirm new password"
                type="password"
                required
                autoComplete="new-password"
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <Button type="submit" className="w-full" loading={loading}>
                Update Password
              </Button>
              <div className="text-center text-xs">
                <Link href="/forgot-password" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                  Request a new reset link
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
