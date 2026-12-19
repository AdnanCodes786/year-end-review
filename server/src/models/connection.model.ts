import { type InferSchemaType, Schema, model } from "mongoose";
import { SOURCES } from "../types.js";

/**
 * One integration (GitHub, Jira or Google Calendar) in a user's session.
 * `secret` holds the access token and the synced activities, always encrypted.
 */
const connectionSchema = new Schema(
  {
    userId: { type: String, ref: "User", required: true, index: true },
    sessionId: { type: String, ref: "Session", required: true },
    source: { type: String, enum: SOURCES, required: true },
    label: { type: String, required: true },
    isSample: { type: Boolean, required: true },
    activityCount: { type: Number, required: true, min: 0 },
    lastError: { type: String, default: null },
    secret: { type: Buffer, required: true },
  },
  { timestamps: true, versionKey: false },
);

// A session can hold each source only once
connectionSchema.index({ sessionId: 1, source: 1 }, { unique: true });

export type ConnectionDoc = InferSchemaType<typeof connectionSchema>;
export const ConnectionModel = model("Connection", connectionSchema);
