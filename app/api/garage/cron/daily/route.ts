import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { waitUntil } from "@vercel/functions";
import { apiError, internalError } from "@/lib/garage/api/errors";
import { getSupabaseAdmin } from "@/lib/garage/supabase/admin";
import { decidePush, type UserSnapshot } from "@/lib/garage/push/summary";
import { sendPush } from "@/lib/garage/push/send";
import { isLocale } from "@/lib/garage/i18n";
import type { Bike, GarageDocument, MaintenanceItem, OdometerReading } from "@/lib/garage/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BATCH = 100;
const TIME_BUDGET_MS = 45_000;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** One batch of ≤100 users with push subscriptions, ordered by user_id after the cursor. */
async function runBatch(cursor: string | null) {
  const db = getSupabaseAdmin();
  let q = db.from("push_subscriptions").select("user_id").order("user_id").limit(BATCH * 5);
  if (cursor) q = q.gt("user_id", cursor);
  const { data: subRows, error: subErr } = await q;
  if (subErr) throw subErr;
  const userIds = [...new Set((subRows ?? []).map((r) => r.user_id as string))].slice(0, BATCH);
  if (!userIds.length) return { processed: 0, sent: 0, next_cursor: null as string | null };

  const [subs, profiles, bikes, items, readings, docs] = await Promise.all([
    db.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth, last_push_at, last_push_digest, last_stale_nudge_at").in("user_id", userIds),
    db.from("profiles").select("id, locale, default_daily_km").in("id", userIds),
    db.from("bikes").select("*").in("user_id", userIds).is("deleted_at", null),
    db.from("maintenance_items").select("*").in("user_id", userIds).is("deleted_at", null).eq("enabled", true),
    db.rpc("garage_cron_readings", { uids: userIds }),
    db.from("documents").select("*").in("user_id", userIds).is("deleted_at", null).not("expires_on", "is", null),
  ]);
  for (const r of [subs, profiles, bikes, items, readings, docs]) if (r.error) throw r.error;

  const now = new Date();
  let sent = 0;
  const byUser = <T extends { user_id: string }>(rows: T[] | null, uid: string) => (rows ?? []).filter((r) => r.user_id === uid);

  await Promise.all(
    userIds.map(async (uid) => {
      const userSubs = byUser(subs.data as Array<{ id: string; user_id: string; endpoint: string; p256dh: string; auth: string; last_push_at: string | null; last_push_digest: string | null; last_stale_nudge_at: string | null }>, uid);
      if (!userSubs.length) return;
      const profile = (profiles.data ?? []).find((p) => p.id === uid);
      const snapshot: UserSnapshot = {
        locale: isLocale(profile?.locale) ? profile!.locale : "en",
        defaultDailyKm: profile?.default_daily_km ?? 30,
        bikes: byUser(bikes.data as Bike[], uid),
        items: byUser(items.data as MaintenanceItem[], uid),
        readings: byUser(readings.data as OdometerReading[], uid),
        documents: byUser(docs.data as GarageDocument[], uid),
      };
      const state = {
        lastPushAt: userSubs.map((s) => s.last_push_at).filter(Boolean).sort().pop() ?? null,
        lastDigest: userSubs[0].last_push_digest,
        lastStaleNudgeAt: userSubs.map((s) => s.last_stale_nudge_at).filter(Boolean).sort().pop() ?? null,
      };
      const decision = decidePush(snapshot, state, now);
      if (!decision.send || !decision.payload) {
        if (decision.digest !== state.lastDigest) {
          // Items left a due state: remember so they can alert again if they come back.
          await db.from("push_subscriptions").update({ last_push_digest: decision.digest }).eq("user_id", uid);
        }
        return;
      }
      let delivered = false;
      for (const sub of userSubs) {
        const result = await sendPush(sub, decision.payload);
        if (result === "gone") await db.from("push_subscriptions").delete().eq("id", sub.id);
        if (result === "sent") delivered = true;
      }
      if (delivered) {
        sent++;
        await db
          .from("push_subscriptions")
          .update({
            last_push_at: now.toISOString(),
            last_push_digest: decision.digest,
            ...(decision.staleNudge ? { last_stale_nudge_at: now.toISOString() } : {}),
          })
          .eq("user_id", uid);
      }
    })
  );

  const more = userIds.length === BATCH || (subRows ?? []).length === BATCH * 5;
  const next = more ? userIds[userIds.length - 1] : null;
  return { processed: userIds.length, sent, next_cursor: next };
}

export async function POST(req: Request) {
  if (!authorized(req)) return apiError("UNAUTHENTICATED", "Invalid cron secret");
  const body = (await req.json().catch(() => ({}))) as { cursor?: string | null };
  let cursor = typeof body.cursor === "string" ? body.cursor : null;
  const started = Date.now();
  let processed = 0;
  let sent = 0;
  try {
    // Work through batches inside one invocation while time allows; hand off the rest to a fresh one.
    do {
      const r = await runBatch(cursor);
      processed += r.processed;
      sent += r.sent;
      cursor = r.next_cursor;
    } while (cursor && Date.now() - started < TIME_BUDGET_MS);

    if (cursor) {
      const self = new URL(req.url);
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 5_000);
      waitUntil(
        fetch(self, {
          method: "POST",
          headers: { Authorization: req.headers.get("authorization")!, "Content-Type": "application/json" },
          body: JSON.stringify({ cursor }),
          signal: ctrl.signal,
        }).catch(() => undefined)
      );
    }
    return NextResponse.json({ processed, sent, next_cursor: cursor });
  } catch (err) {
    return internalError(err);
  }
}
