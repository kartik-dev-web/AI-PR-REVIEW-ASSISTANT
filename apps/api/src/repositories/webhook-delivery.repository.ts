// Persistence for webhook delivery dedupe.
import { isDuplicateKeyError } from '../lib/mongo.js';
import { WebhookDeliveryModel } from '../models/webhook-delivery.model.js';

// Returns false when the delivery was already claimed. Relying on the unique
// index (rather than find-then-insert) keeps this safe under concurrent
// deliveries of the same event.
export async function claimDelivery(deliveryId: string, event: string): Promise<boolean> {
  try {
    await WebhookDeliveryModel.create({ deliveryId, event });
    return true;
  } catch (err) {
    if (isDuplicateKeyError(err)) return false;
    throw err;
  }
}

export async function releaseDelivery(deliveryId: string): Promise<void> {
  await WebhookDeliveryModel.deleteOne({ deliveryId });
}
