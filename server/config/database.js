import mongoose from "mongoose";

/** Connects to MongoDB. Rejects with a readable error (the URI/credentials are never included). */
export async function connectDatabase(uri, { timeoutMs = 8000, dbName } = {}) {
  if (!uri) throw new Error("MONGODB_URI is not set. Add it to server/.env (see .env.example).");
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: timeoutMs, ...(dbName && { dbName }) });
  } catch (err) {
    throw new Error(`Could not connect to MongoDB (${err.name}). Is MongoDB running and MONGODB_URI correct?`);
  }
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
