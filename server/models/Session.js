import mongoose from "mongoose";

// One document per signed-in browser. Only a hash of the cookie token is stored.
const sessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    expiresAt: { type: Date, required: true, expires: 0 } // MongoDB removes expired sessions
  },
  { timestamps: true }
);

export const Session = mongoose.model("Session", sessionSchema);
