"use client";

import { useCallback, useEffect, useState } from "react";
import { authHeader } from "@/lib/supabase/client";

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return new Uint8Array([...raw].map((c) => c.charCodeAt(0)));
}

type State = {
  supported: boolean;
  permission: NotificationPermission | "unknown";
  subscribed: boolean;
};

export type UsePushNotifications = State & {
  /** Register this device for the signed-in player. */
  subscribe: () => Promise<boolean>;
};

/** `userId` is who's signed in: signing out turns this device's notifications off. */
export function usePushNotifications(userId: string | null): UsePushNotifications {
  const [state, setState] = useState<State>({
    supported: false,
    permission: "unknown",
    subscribed: false,
  });

  useEffect(() => {
    const supported =
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;

    if (!supported) {
      setState({ supported: false, permission: "unknown", subscribed: false });
      return;
    }

    // Reported together: "allowed but not subscribed" offers notifications, so
    // it must not show while the subscription is still being looked up.
    let current = true;
    navigator.serviceWorker.ready.then((reg) =>
      reg.pushManager.getSubscription().then((sub) => {
        if (!current) return;
        setState({
          supported: true,
          permission: Notification.permission,
          subscribed: !!sub,
        });
      }),
    );

    return () => {
      current = false;
    };
  }, [userId]);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!VAPID_PUBLIC) return false;
    try {
      const permission = await Notification.requestPermission();
      setState((s) => ({ ...s, permission }));
      if (permission !== "granted") return false;

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
      });

      const { endpoint, keys } = sub.toJSON() as {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      };

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth }),
      });

      if (!res.ok) return false;
      setState((s) => ({ ...s, subscribed: true }));
      return true;
    } catch (err) {
      console.error("push subscribe:", err);
      return false;
    }
  }, []);

  return { ...state, subscribe };
}
