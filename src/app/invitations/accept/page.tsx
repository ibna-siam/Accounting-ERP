"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, SuccessState } from "@/components/ui/states";

export default function AcceptInvitationPage() {
  const [status, setStatus] = React.useState<"idle" | "loading" | "accepted" | "error">("idle");
  const [message, setMessage] = React.useState("");

  const onAccept = async () => {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    if (!token) {
      setStatus("error");
      setMessage("Missing invitation token in URL.");
      return;
    }
    setStatus("loading");
    const res = await fetch("/api/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "accept", token }),
    });
    const j = await res.json();
    if (!res.ok) {
      setStatus("error");
      setMessage(j.error?.message ?? "Unable to accept invitation.");
      return;
    }
    setStatus("accepted");
    setMessage("Invitation accepted. Your membership is now active.");
  };

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-md items-center justify-center py-8">
      <Card className="w-full">
        <CardHeader>
          <div className="space-y-1">
            <CardTitle>Accept Organization Invitation</CardTitle>
            <CardDescription>You must be signed in with the invited email address.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === "error" && <ErrorState message={message} />}
          {status === "accepted" ? (
            <div className="space-y-3">
              <SuccessState title="Membership Active" message={message} />
              <Link href="/admin/organizations">
                <Button className="w-full">Open Organizations</Button>
              </Link>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button onClick={onAccept} loading={status === "loading"} className="flex-1">
                Accept Invitation
              </Button>
              <Link href="/login">
                <Button variant="secondary">Sign In</Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
