import { requireString } from "../../common/http.ts";

export function validateVerifyPayment(raw: unknown) {
  const b = (raw || {}) as { orderId?: unknown; paymentId?: string; signature?: string };
  return {
    orderId: requireString(b.orderId, "orderId"),
    paymentId: b.paymentId,
    signature: b.signature,
    rawPayload: JSON.stringify(b),
  };
}

export function validateWebhook(body: unknown, sigHeader: unknown, rawBody?: string) {
  const payload = (body || {}) as {
    event?: string;
    payload?: { payment?: { entity?: { order_id?: string; id?: string } } };
  };
  const entity = payload.payload?.payment?.entity;
  return {
    event: payload.event,
    orderId: entity?.order_id,
    paymentId: entity?.id || `pay_wh_${Date.now()}`,
    signature: typeof sigHeader === "string" ? sigHeader : "",
    rawBody: rawBody || JSON.stringify(payload),
  };
}
