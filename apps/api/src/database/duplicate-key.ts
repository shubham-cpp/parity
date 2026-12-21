import { mongo } from 'mongoose';

/** Whether MongoDB refused a write because another one stored the same unique key first. */
export const isDuplicateKey = (error: unknown) =>
  error instanceof mongo.MongoServerError && error.code === 11000;
