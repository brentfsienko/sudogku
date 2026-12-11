"use client";

import { useEffect, useState } from "react";
import { isStandalonePwa } from "@/lib/pwa/standalone";

type Props = {
  context?: "reset-password" | "general";
};

export function PwaBrowserHint({ context = "general" }: Props) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    setShow(!isStandalonePwa());
  }, []);

  if (!show) return null;

  const copy =
    context === "reset-password"
      ? "iPhone opens email links in Safari or Chrome, not your Sudogku home screen app. Set your new password here, then open Sudogku from your home screen and sign in with your new password."
      : "You are in the browser, not the home screen app. Open Sudogku from your home screen for the full app experience.";

  return (
    <div className="px-panel mb-4 rounded-md bg-[var(--primary-soft)] px-4 py-3 text-sm leading-snug text-[var(--foreground)]">
      {copy}
    </div>
  );
}
