import "server-only";
import * as webpush from "web-push";
import { serverEnv } from "@/lib/garage/env";

let configured = false;

function configure() {
  if (configured) return;
  webpush.setVapidDetails(serverEnv("VAPID_SUBJECT"), serverEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), serverEnv("VAPID_PRIVATE_KEY"));
  configured = true;
}

export interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type SendResult = "sent" | "gone" | "failed";

/** Sends one Web Push. 404/410 mean the subscription is dead and must be deleted. */
export async function sendPush(sub: StoredSubscription, payload: { title: string; body: string; url: string }): Promise<SendResult> {
  configure();
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 12, urgency: "normal" }
    );
    return "sent";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.warn("[garage push] send failed", status);
    return "failed";
  }
}
