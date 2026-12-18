"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** `next` is only followed when it is a same-site path. */
function safeNext(value: string | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function LoginForm({ next }: { next?: string }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError(null);
        try {
          const response = await fetch("/api/console/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ passcode }),
          });
          const data = (await response.json()) as { error?: string };
          if (!response.ok) {
            setError(data.error ?? `HTTP ${response.status}`);
            return;
          }
          // A full navigation, so the header and every server component see the new cookie.
          window.location.assign(safeNext(next));
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="passcode" className="text-[0.875rem] font-medium text-ink">
          Access code
        </Label>
        <Input
          id="passcode"
          type="password"
          autoComplete="current-password"
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "passcode-error" : undefined}
          className="h-12 rounded-[14px] px-4 font-mono text-base tracking-[0.08em]"
          required
        />
        {error ? (
          <p id="passcode-error" role="alert" className="text-sm text-bad">
            {error}
          </p>
        ) : null}
      </div>
      <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || passcode.length === 0}>
        {pending ? "Logging in…" : "Log in"}
      </Button>
    </form>
  );
}
