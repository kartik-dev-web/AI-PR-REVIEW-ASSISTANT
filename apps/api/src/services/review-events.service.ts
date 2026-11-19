// Tells connected dashboards that a review changed. Called after every status
// change, so the dashboard shows progress without polling.
import { logger } from '../lib/logger.js';
import { reviewEvents } from '../lib/review-events.js';
import { findReviewListItem } from '../repositories/review-query.repository.js';

// A failed notification must never fail the work it describes: the review has
// already been saved, and the dashboard catches up on its next refresh.
export async function announceReview(reviewId: string): Promise<void> {
  try {
    const item = await findReviewListItem(reviewId);
    if (item) await reviewEvents.publish(item);
  } catch (err) {
    logger.warn({ err, reviewId }, 'Could not announce review update');
  }
}
