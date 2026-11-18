// Records which GitHub webhook deliveries have been handled. The unique index
// on deliveryId is what makes webhook handling idempotent.
import { model, Schema } from 'mongoose';

// GitHub only allows redelivery for a few days, so old records are safe to drop.
const RETENTION_SECONDS = 30 * 24 * 60 * 60;

const webhookDeliverySchema = new Schema({
  deliveryId: { type: String, required: true, unique: true },
  event: { type: String, required: true },
  receivedAt: { type: Date, default: Date.now, expires: RETENTION_SECONDS },
});

export const WebhookDeliveryModel = model('WebhookDelivery', webhookDeliverySchema);
