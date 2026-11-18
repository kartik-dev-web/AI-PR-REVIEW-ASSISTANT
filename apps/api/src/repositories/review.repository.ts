// All MongoDB access for reviews. Services call these functions and never
// touch the Mongoose model directly.
import { type PrState, ReviewModel, type ReviewStatus } from '../models/review.model.js';

export interface NewReview {
  installationId: number;
  repoId: number;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  prAuthor: string;
  prUrl: string;
  headSha: string;
}

export interface ReviewRef {
  id: string;
  status: ReviewStatus;
}

// Returns the review for this commit, creating it as `queued` if it does not
// exist yet. An atomic upsert means two events for the same commit can never
// create two reviews.
export async function findOrCreateReview(input: NewReview): Promise<ReviewRef> {
  const { repoId, prNumber, headSha, ...details } = input;
  const review = await ReviewModel.findOneAndUpdate(
    { repoId, prNumber, headSha },
    { $setOnInsert: details },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  return { id: review.id, status: review.status };
}

export async function setPrState(repoId: number, prNumber: number, state: PrState): Promise<void> {
  await ReviewModel.updateMany({ repoId, prNumber }, { prState: state });
}
