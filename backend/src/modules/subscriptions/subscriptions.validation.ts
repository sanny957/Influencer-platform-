import { z } from "zod";
import { parseSchema, trimmedString } from "../../common/http.ts";

const verifyPaymentSchema = z.object({
  orderId: trimmedString("orderId"),
  paymentId: z.string().trim().optional(),
  signature: z.string().trim().optional(),
});

const webhookBodySchema = z
  .object({
    event: z.string().trim().optional(),
    payload: z
      .object({
        payment: z
          .object({
            entity: z
              .object({
                order_id: z.string().trim().optional(),
                id: z.string().trim().optional(),
              })
              .optional(),
          })
          .optional(),
      })
      .optional(),
  })
  .loose();

export function validateVerifyPayment(raw: unknown) {
  const parsed = parseSchema(verifyPaymentSchema, raw ?? {});
  return { ...parsed, rawPayload: JSON.stringify(raw ?? {}) };
}

export function validateWebhook(
  body: unknown,
  sigHeader: unknown,
  rawBody?: string,
) {
  const parsed = parseSchema(webhookBodySchema, body ?? {});
  const entity = parsed.payload?.payment?.entity;
  return {
    event: parsed.event,
    orderId: entity?.order_id,
    paymentId: entity?.id || `pay_wh_${Date.now()}`,
    signature: typeof sigHeader === "string" ? sigHeader.trim() : "",
    rawBody: rawBody || JSON.stringify(body ?? {}),
  };
}
