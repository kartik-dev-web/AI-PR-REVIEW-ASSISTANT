// Persistence for dashboard users.
import { UserModel } from '../models/user.model.js';

export interface UserProfile {
  githubId: number;
  login: string;
  avatarUrl: string;
}

// GitHub logins can be renamed, so the profile is refreshed on every login.
export async function upsertUser(profile: UserProfile): Promise<void> {
  await UserModel.updateOne(
    { githubId: profile.githubId },
    { $set: { login: profile.login, avatarUrl: profile.avatarUrl, lastLoginAt: new Date() } },
    { upsert: true },
  );
}
