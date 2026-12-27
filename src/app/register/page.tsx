"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { ErrorState, SuccessState } from "@/components/ui/states";
import { signUp } from "@/lib/auth/client";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [created, setCreated] = React.useState(false);

  React.useEffect(() => {
    if (!created) return;
    const timer = setTimeout(() => {
      router.push("/admin/organizations");
      router.refresh();
    }, 800);
    return () => clearTimeout(timer);
  }, [created, router]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Full name is required.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      if (res.error) {
        setError(res.error.message ?? "Unable to create account.");
        return;
      }
      setCreated(true);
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
            <CardTitle className="text-lg">Create your account</CardTitle>
            <CardDescription>Start a new organization or accept an existing invitation.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {created ? (
            <div className="space-y-4">
              <SuccessState
                title="Account created"
                message="Your account is ready. Redirecting to organization setup..."
              />
              <Link href="/admin/organizations">
                <Button className="w-full">Continue to Organization Setup</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              {error && <ErrorState title="Registration failed" message={error} />}
              <TextInput
                label="Full name"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
              />
              <TextInput
                label="Work email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@company.com"
              />
              <TextInput
                label="Password"
                type="password"
                required
                autoComplete="new-password"
                minLength={10}
                hint="Minimum 10 characters."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <TextInput
                label="Confirm password"
                type="password"
                required
                autoComplete="new-password"
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <div className="text-right text-xs">
                <Link href="/login" className="text-[var(--brand-primary)] hover:underline">
                  Already have an account? Sign in
                </Link>
              </div>
              <Button type="submit" className="w-full" loading={loading}>
                Create Account
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
