import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createHmac } from "node:crypto";
import { entitlementChangeFor, verifyWebhookSignature } from "@/lib/garage/billing/razorpay";

describe("razorpay webhook", () => {
  it("verifies signatures in constant time", () => {
    const body = '{"event":"subscription.charged"}';
    const sig = createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyWebhookSignature(body, sig, "wrong")).toBe(false);
    expect(verifyWebhookSignature(body, null, "s3cret")).toBe(false);
    expect(verifyWebhookSignature(body + " ", sig, "s3cret")).toBe(false);
  });

  const sub = (event: string, current_end: number | null = 1_800_000_000) => ({
    event,
    payload: { subscription: { entity: { id: "sub_1", current_end, notes: { user_id: "u1" } } } },
  });

  it("activates with 3 days grace", () => {
    const c = entitlementChangeFor(sub("subscription.charged"));
    expect(c).toMatchObject({ kind: "activate", userId: "u1", subscriptionId: "sub_1" });
    if (c.kind === "activate") expect(Date.parse(c.expiresAt)).toBe((1_800_000_000 + 3 * 86_400) * 1000);
  });
  it("keeps tier on cancel/complete, halts on halted", () => {
    expect(entitlementChangeFor(sub("subscription.cancelled")).kind).toBe("keep");
    expect(entitlementChangeFor(sub("subscription.completed")).kind).toBe("keep");
    expect(entitlementChangeFor(sub("subscription.halted")).kind).toBe("halt");
  });
  it("ignores unknown events and events without user_id", () => {
    expect(entitlementChangeFor(sub("payment.captured")).kind).toBe("ignore");
    expect(entitlementChangeFor({ event: "subscription.charged", payload: { subscription: { entity: { id: "s", notes: [] } } } }).kind).toBe("ignore");
  });
});
