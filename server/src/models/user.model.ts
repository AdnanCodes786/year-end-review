import { type InferSchemaType, Schema, model } from "mongoose";

/** A local account. Passwords are only ever stored as a salted scrypt hash. */
const userSchema = new Schema(
  {
    _id: { type: String, required: true }, // uid, e.g. "usr_<uuid>"
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    salt: { type: String, required: true, select: false },
    passwordHash: { type: String, required: true, select: false },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export const UserModel = model("User", userSchema);
