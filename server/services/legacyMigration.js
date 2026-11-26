// Gives transactions saved before accounts existed to one shop. Adds `shopId`; changes nothing else.
// Works on the raw MongoDB collection so Mongoose does not touch updatedAt or any other field.
const UNOWNED = { shopId: null }; // matches a missing field as well

export const findUnowned = (collection) => collection.find(UNOWNED).toArray();

export async function assignTransactions(collection, ids, shopId) {
  const result = await collection.updateMany({ _id: { $in: ids }, ...UNOWNED }, { $set: { shopId } });
  return result.modifiedCount;
}

/** Undo: removes shopId, but only from the listed records that still belong to that shop. */
export async function unassignTransactions(collection, ids, shopId) {
  const result = await collection.updateMany({ _id: { $in: ids }, shopId }, { $unset: { shopId: "" } });
  return result.modifiedCount;
}
