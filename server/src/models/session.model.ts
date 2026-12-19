import { type InferSchemaType, Schema, model } from "mongoose";

/**
 * A user's workspace. Each user has exactly one, so signing in again reopens it.
 * `state` holds links, initiatives and AI results. It is encrypted because it contains work data.
 */
const sessionSchema = new Schema(
  {
    _id: { type: String, required: true }, // sent by the client as x-session-id
    userId: { type: String, ref: "User", required: true, unique: true },
    range: {
      type: new Schema({ from: { type: String, required: true }, to: { type: String, required: true } }, { _id: false }),
      default: null,
    },
    state: { type: Buffer, required: true },
    lastActiveAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

sessionSchema.virtual("connections", { ref: "Connection", localField: "_id", foreignField: "sessionId" });

export type SessionDoc = InferSchemaType<typeof sessionSchema>;
export const SessionModel = model("Session", sessionSchema);
