"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FacadeMark } from "@/components/brand-mark";
import { LoginForm } from "@/components/login-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

/** `next` is only followed when it is a same-site path. */
function safeNext(value: string | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

const CODE_LENGTH = 6;

type Step = { kind: "email" } | { kind: "code"; email: string } | { kind: "passcode" };

/**
 * Log in and sign up are one flow: an email, then a six-digit code from the inbox. An unknown email
 * becomes a new account on the first code (Better Auth email OTP). The operator's access code stays
 * one click away for the console's cost-bearing actions.
 */
export function AuthCard({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const target = safeNext(next);

  async function sendCode(address: string) {
    setPending(true);
    setError(null);
    try {
      const { error: failure } = await authClient.emailOtp.sendVerificationOtp({ email: address, type: "sign-in" });
      if (failure) {
        setError(failure.message ?? "The code could not be sent. Try again.");
        return false;
      }
      return true;
    } finally {
      setPending(false);
    }
  }

  const title = step.kind === "code" ? "Check your inbox" : step.kind === "passcode" ? "Operator access" : mode === "signup" ? "Create your account" : "Welcome back";
  const subtitle =
    step.kind === "code" ? (
      <>
        We sent a six-digit code to <span className="font-medium whitespace-nowrap text-ink">{step.email}</span>.
      </>
    ) : step.kind === "passcode" ? (
      "The console access code unlocks the operator's actions."
    ) : mode === "signup" ? (
      "Put your app behind Potemkin in a few minutes."
    ) : (
      "Log in to your Potemkin console."
    );

  return (
    <section aria-labelledby="auth-title" className="hero-frame flex w-full max-w-[26rem] flex-col gap-8 rounded-[28px] px-8 pt-10 pb-8">
      <div className="flex flex-col items-center gap-5 text-center">
        <FacadeMark className="size-10" />
        <div className="flex flex-col gap-2">
          <h1 id="auth-title" className="display text-[2rem] leading-[1.1]">
            {title}
          </h1>
          <p className="text-[0.9375rem] text-muted-foreground">{subtitle}</p>
        </div>
      </div>

      {step.kind === "email" ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const address = email.trim().toLowerCase();
            if (await sendCode(address)) setStep({ kind: "code", email: address });
          }}
        >
          {mode === "signup" ? (
            <Field id="name" label="Name">
              <Input id="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="h-12 rounded-[14px] px-4 text-base" />
            </Field>
          ) : null}
          <Field id="email" label="Work email" error={error}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "email-error" : undefined}
              placeholder="you@company.com"
              className="h-12 rounded-[14px] px-4 text-base"
            />
          </Field>
          <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || email.trim().length === 0}>
            {pending ? "Sending the code…" : "Continue with email"}
          </Button>
        </form>
      ) : null}

      {step.kind === "code" ? (
        <CodeStep
          email={step.email}
          name={mode === "signup" ? name.trim() : ""}
          target={target}
          onBack={() => {
            setError(null);
            setStep({ kind: "email" });
          }}
          onResend={() => sendCode(step.email)}
        />
      ) : null}

      {step.kind === "passcode" ? <LoginForm next={target} /> : null}

      <div className="flex flex-col items-center gap-2 text-center text-[0.8125rem] text-muted-foreground">
        {step.kind === "passcode" ? (
          <button type="button" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink" onClick={() => setStep({ kind: "email" })}>
            Use your email instead
          </button>
        ) : (
          <>
            {mode === "login" ? (
              <p>
                New to Potemkin?{" "}
                <Link href={`/signup${next ? `?next=${encodeURIComponent(target)}` : ""}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                  Create an account
                </Link>
              </p>
            ) : (
              <p>
                Already have an account?{" "}
                <Link href={`/login${next ? `?next=${encodeURIComponent(target)}` : ""}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                  Log in
                </Link>
              </p>
            )}
            <button type="button" className="hover:text-ink" onClick={() => setStep({ kind: "passcode" })}>
              Operator? Use the access code
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-[0.875rem] font-medium text-ink">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function CodeStep({
  email,
  name,
  target,
  onBack,
  onResend,
}: {
  email: string;
  name: string;
  target: string;
  onBack: () => void;
  onResend: () => Promise<boolean>;
}) {
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: CODE_LENGTH }, () => ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resent, setResent] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  // The first box takes focus when the step opens: the user came here to type the code.
  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  async function verify(code: string) {
    setPending(true);
    setError(null);
    try {
      const { error: failure } = await authClient.signIn.emailOtp({ email, otp: code, ...(name ? { name } : {}) });
      if (failure) {
        setError(failure.message ?? "That code did not work.");
        setDigits(Array.from({ length: CODE_LENGTH }, () => ""));
        refs.current[0]?.focus();
        return;
      }
      window.location.assign(target);
    } finally {
      setPending(false);
    }
  }

  function fill(from: number, value: string) {
    const clean = value.replace(/\D/g, "");
    if (!clean) return;
    const nextDigits = [...digits];
    for (let offset = 0; offset < clean.length && from + offset < CODE_LENGTH; offset += 1) nextDigits[from + offset] = clean[offset]!;
    setDigits(nextDigits);
    const filled = Math.min(from + clean.length, CODE_LENGTH - 1);
    refs.current[filled]?.focus();
    if (nextDigits.every((digit) => digit !== "")) void verify(nextDigits.join(""));
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (digits.every((digit) => digit !== "")) void verify(digits.join(""));
      }}
    >
      <fieldset className="flex flex-col gap-3" aria-describedby={error ? "code-error" : undefined}>
        <legend className="sr-only">Six-digit code</legend>
        <div className="flex justify-between gap-2">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(element) => {
                refs.current[index] = element;
              }}
              aria-label={`Digit ${index + 1}`}
              inputMode="numeric"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              maxLength={CODE_LENGTH}
              value={digit}
              disabled={pending}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "") {
                  const nextDigits = [...digits];
                  nextDigits[index] = "";
                  setDigits(nextDigits);
                  return;
                }
                fill(index, value.length > 1 ? value.slice(digit ? 1 : 0) : value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Backspace" && digits[index] === "" && index > 0) refs.current[index - 1]?.focus();
              }}
              onPaste={(event) => {
                event.preventDefault();
                fill(0, event.clipboardData.getData("text"));
              }}
              className={cn(
                "h-14 w-full min-w-0 rounded-[14px] border border-input bg-white text-center font-mono text-[1.5rem] text-ink shadow-[0_1px_2px_rgba(28,25,23,0.04)] transition-[border-color,box-shadow] duration-150 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
                error && "border-bad",
              )}
            />
          ))}
        </div>
        {error ? (
          <p id="code-error" role="alert" className="text-sm text-bad">
            {error}
          </p>
        ) : null}
      </fieldset>
      <Button type="submit" size="lg" className="h-12 text-base" disabled={pending || digits.some((digit) => digit === "")}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      <div className="flex items-center justify-between text-[0.8125rem] text-muted-foreground">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 hover:text-ink">
          <ArrowLeft aria-hidden className="size-3.5" />
          Different email
        </button>
        <button
          type="button"
          disabled={resent}
          onClick={async () => {
            if (await onResend()) setResent(true);
          }}
          className="hover:text-ink disabled:opacity-60"
        >
          {resent ? "New code sent" : "Send a new code"}
        </button>
      </div>
    </form>
  );
}
