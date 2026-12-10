"use client";

import { useCallback, useEffect, useState } from "react";
import { savePushSubscriptionAction } from "@/app/actions/profile";
import { Button } from "@/components/ui/button";

type PushState = "loading" | "unsupported" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Registers the service worker and manages this phone's web-push subscription. */
export function usePush(vapidPublicKey: string) {
  const [state, setState] = useState<PushState>("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !vapidPublicKey) {
        if (!cancelled) setState("unsupported");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      if (cancelled) return;
      if (Notification.permission === "denied") setState("denied");
      else setState(sub ? "on" : "off");
      // Keep the server copy fresh (e.g. after a browser rotated the subscription).
      if (sub) await savePushSubscriptionAction(sub.toJSON());
    })().catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [vapidPublicKey]);

  const enable = useCallback(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "off");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
    await savePushSubscriptionAction(sub.toJSON());
    setState("on");
  }, [vapidPublicKey]);

  return { state, enable };
}

/** Card on the parent home screen; hidden once notifications are on (or impossible). */
export function EnablePushCard({ vapidPublicKey, labels }: { vapidPublicKey: string; labels: { title: string; body: string; button: string } }) {
  const { state, enable } = usePush(vapidPublicKey);
  if (state !== "off") return null;
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-soft p-4">
      <div className="flex-1">
        <p className="text-sm font-semibold text-primary">{labels.title}</p>
        <p className="text-xs text-muted">{labels.body}</p>
      </div>
      <Button onClick={enable} className="min-h-10 px-4 text-sm">
        {labels.button}
      </Button>
    </div>
  );
}

export function PushRow({
  vapidPublicKey,
  labels,
}: {
  vapidPublicKey: string;
  labels: { title: string; on: string; off: string; turnOn: string; unsupported: string; denied: string };
}) {
  const { state, enable } = usePush(vapidPublicKey);
  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{labels.title}</span>
        {state === "on" && <span className="text-sm font-semibold text-success">{labels.on}</span>}
        {state === "off" && (
          <Button onClick={enable} className="min-h-9 px-3 text-sm">
            {labels.turnOn}
          </Button>
        )}
        {(state === "unsupported" || state === "denied") && <span className="text-sm text-muted">{labels.off}</span>}
      </div>
      {state === "unsupported" && <p className="mt-1 text-xs text-muted">{labels.unsupported}</p>}
      {state === "denied" && <p className="mt-1 text-xs text-muted">{labels.denied}</p>}
    </div>
  );
}
