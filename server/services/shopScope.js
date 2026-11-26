// The only way routes touch transactions: every read and write is forced to one shop.
export function scopeToShop(Transaction, shopId) {
  if (!shopId) throw new Error("scopeToShop needs a shopId");
  return {
    create: (doc) => Transaction.create({ ...doc, shopId }), // shopId last: input cannot override it
    find: (filter, projection) => Transaction.find({ ...filter, shopId }, projection),
    aggregate: (pipeline) => Transaction.aggregate([{ $match: { shopId } }, ...pipeline])
  };
}
