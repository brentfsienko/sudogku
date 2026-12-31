"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PawIcon } from "@/components/icons";
import { markAuthIntroCompleted } from "@/lib/auth/onboarding";
import { passwordsMatch } from "@/lib/auth/password";
import { trackRedditSignUp } from "@/lib/analytics/reddit";
import { trackSignUpStep, type SignUpSource } from "@/lib/analytics/signUp";
import { useOnline } from "@/lib/hooks/useOnline";
import type { UseUserData } from "@/lib/stats/useUserData";

type Mode = "signin" | "signup" | "forgot";

type Props = {
  open: boolean;
  userData: UseUserData;
  onClose: () => void;
  /** Form shown first. "signup" also words the dialog as saving progress. */
  initialMode?: "signin" | "signup";
  /** Where the dialog was opened from, for the sign-up funnel. */
  source?: SignUpSource;
};

export function SignInGate({
  open,
  userData,
  onClose,
  initialMode = "signin",
  source = "home",
}: Props) {
  const online = useOnline();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (userData.user) {
      markAuthIntroCompleted();
      onClose();
    }
  }, [userData.user, onClose]);

  useEffect(() => {
    if (open && !online) {
      onClose();
    }
  }, [open, online, onClose]);

  const visible = open && userData.authConfigured && !userData.user && online;
  useEffect(() => {
    if (visible) trackSignUpStep("opened", source);
  }, [visible, source]);

  if (!visible) return null;

  // This dialog outlives being closed, so leave nothing for whoever opens it next.
  function finish() {
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setStatus("idle");
    onClose();
  }

  async function submit() {
    if (!navigator.onLine) {
      setStatus("error");
      setError("You're offline — sign in needs a connection.");
      return;
    }
    setStatus("loading");
    setError(null);
    setInfo(null);

    if (mode === "forgot") {
      const res = await userData.resetPassword(email);
      if (res.ok) {
        toast.success("reset link sent — check your inbox 🐾", {
          duration: 5000,
        });
        finish();
      } else {
        setStatus("error");
        setError(res.error ?? "Something went wrong.");
      }
      return;
    }

    if (mode === "signup") {
      const check = passwordsMatch(password, confirmPassword);
      if (!check.ok) {
        setStatus("error");
        setError(check.error);
        return;
      }
      const res = await userData.signUp(email, password);
      if (!res.ok) {
        setStatus("error");
        setError(res.error ?? "Could not create account.");
        return;
      }
      trackRedditSignUp();
      trackSignUpStep("completed", source);
      if (res.needsConfirmation) {
        setInfo("Account created. Check your email to confirm, then sign in.");
        setMode("signin");
        setPassword("");
        setConfirmPassword("");
        setStatus("idle");
        return;
      }
      markAuthIntroCompleted();
      finish();
      return;
    }

    const res = await userData.signInWithPassword(email, password);
    if (res.ok) {
      markAuthIntroCompleted();
      finish();
    } else {
      setStatus("error");
      setError(res.error ?? "Sign in failed.");
    }
  }

  function continueOnDevice() {
    markAuthIntroCompleted();
    onClose();
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setPassword("");
    setConfirmPassword("");
    setStatus("idle");
  }

  const title =
    mode === "signup"
      ? "Create account"
      : mode === "forgot"
        ? "Reset password"
        : "Sign in";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-in-gate-title"
    >
      <div className="animate-float-in w-full max-w-sm px-dialog bg-white p-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="text-[var(--primary)]">
            <PawIcon width={22} height={22} />
          </span>
          <h2
            id="sign-in-gate-title"
            className="font-pixel text-sm text-[var(--foreground)]"
          >
            {title}
          </h2>
        </div>

        {info ? (
          <p className="mb-3 text-sm text-[var(--muted)]">{info}</p>
        ) : (
          <p className="mb-3 text-sm text-[var(--foreground)]">
            {mode === "forgot"
              ? "Enter your email and we'll send a reset link."
              : mode === "signup" && initialMode === "signup"
                ? "It's free. Your streak, bones and pup come with you, on any device."
                : "Sign in with email and password to sync stats and play with friends."}
          </p>
        )}

        <div className="flex flex-col gap-2.5">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="email"
            className="ui-input w-full rounded-md border-2 border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm outline-none focus:border-[var(--foreground)]"
          />
          {mode !== "forgot" && (
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className="ui-input w-full rounded-md border-2 border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm outline-none focus:border-[var(--foreground)]"
            />
          )}
          {mode === "signup" && (
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              autoComplete="new-password"
              className="ui-input w-full rounded-md border-2 border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-sm outline-none focus:border-[var(--foreground)]"
            />
          )}
          <button
            type="button"
            onClick={submit}
            disabled={status === "loading"}
            className="px-btn ui-button rounded-md bg-[var(--foreground)] py-2.5 text-sm font-bold text-white disabled:opacity-60"
          >
            {status === "loading"
              ? "…"
              : mode === "forgot"
                ? "Send reset link"
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}
          </button>
          {error && <p className="text-xs text-[#ef6f6c]">{error}</p>}

          <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs font-semibold">
            {mode === "signin" && (
              <>
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  className="text-[var(--primary)] underline underline-offset-2"
                >
                  Create account
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="text-[var(--muted)] underline underline-offset-2"
                >
                  Forgot password?
                </button>
              </>
            )}
            {mode !== "signin" && (
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="text-[var(--primary)] underline underline-offset-2"
              >
                {mode === "signup"
                  ? "Already have an account? Sign in"
                  : "Back to sign in"}
              </button>
            )}
          </div>

          {(mode === "signin" || initialMode === "signup") && (
            <button
              type="button"
              onClick={continueOnDevice}
              className="text-xs font-semibold text-[var(--muted)] underline underline-offset-2"
            >
              {initialMode === "signup" ? "Not now" : "Continue on this device"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
