import { mongo, type Model, type QueryFilter, type UpdateQuery } from 'mongoose';

/**
 * Changes a document, or makes it on the first change. When two first changes arrive together, the
 * unique index lets only one make the document, so the other tries again and then finds it.
 */
export async function upsert<T>(
  model: Model<T>,
  filter: QueryFilter<T>,
  update: UpdateQuery<T>,
): Promise<void> {
  const change = () => model.updateOne(filter, update, { upsert: true });
  try {
    await change();
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
    await change();
  }
}
