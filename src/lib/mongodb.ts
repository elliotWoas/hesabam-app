import mongoose, { type ClientSession } from "mongoose";
import { getEnv, requireMongoUri } from "@/lib/env";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __hesabamMongoose: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__hesabamMongoose ?? {
  conn: null,
  promise: null,
};

if (!globalThis.__hesabamMongoose) {
  globalThis.__hesabamMongoose = cached;
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = requireMongoUri();
    cached.promise = mongoose
      .connect(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10000,
      })
      .then((m) => {
        cached.conn = m;
        return m;
      })
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  return cached.promise;
}

export async function disconnectDatabaseForTests(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  cached.conn = null;
  cached.promise = null;
}

function isStandaloneTransactionUnsupported(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: number }).code;
  const message = (err as { message?: string }).message ?? "";
  return (
    code === 20 ||
    /Transaction numbers are only allowed on a replica set/i.test(message)
  );
}

/**
 * Runs work inside a MongoDB multi-document transaction session when supported
 * by the deployment (replica set / mongos). In non-production standalone dev
 * environments without a replica set, falls back gracefully to direct execution.
 */
export async function runInTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>
): Promise<T> {
  await connectToDatabase();
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    if (
      getEnv().NODE_ENV !== "production" &&
      isStandaloneTransactionUnsupported(err)
    ) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
