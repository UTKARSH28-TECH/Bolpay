// The only way sale routes touch the database: every read and write is forced to one shop.
export function scopeToShop(Model, shopId) {
  if (!shopId) throw new Error("scopeToShop needs a shopId");
  return {
    create: (doc) => Model.create({ ...doc, shopId }), // shopId last: input cannot override it
    find: (filter, projection) => Model.find({ ...filter, shopId }, projection),
    findOne: (filter) => Model.findOne({ ...filter, shopId }),
    aggregate: (pipeline) => Model.aggregate([{ $match: { shopId } }, ...pipeline])
  };
}
