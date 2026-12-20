import mongoose from 'mongoose';
import { configError } from './http.js';

// Reuse the connection across serverless invocations.
let cached = globalThis.__popsyMongo;
if (!cached) cached = globalThis.__popsyMongo = { conn: null, promise: null };

export async function db() {
  if (cached.conn) return cached.conn;
  if (!process.env.MONGODB_URI) throw configError('The database (MONGODB_URI)');
  cached.promise ||= mongoose.connect(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB || undefined,
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 5,
  });
  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }
  return cached.conn;
}
