// A person who has logged into the dashboard with GitHub. Only public profile
// fields are stored; email addresses are deliberately not requested.
import { model, Schema } from 'mongoose';

const userSchema = new Schema(
  {
    githubId: { type: Number, required: true, unique: true },
    login: { type: String, required: true },
    avatarUrl: { type: String, required: true },
    lastLoginAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const UserModel = model('User', userSchema);
