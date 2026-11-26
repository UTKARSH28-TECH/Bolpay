// The only way sale routes touch the database: every read and write is forced to one shop.
export function scopeToShop(Model, shopId) {
  if (!shopId) throw new Error("scopeToShop needs a shopId");
  return {
    // shopId last: input cannot override it. `options` carries a transaction session.
    create: async (doc, options) => (options ? (await Model.create([{ ...doc, shopId }], options))[0] : Model.create({ ...doc, shopId })),
    find: (filter, ...rest) => Model.find({ ...filter, shopId }, ...rest),
    findOne: (filter, ...rest) => Model.findOne({ ...filter, shopId }, ...rest),
    count: (filter) => Model.countDocuments({ ...filter, shopId }),
    aggregate: (pipeline) => Model.aggregate([{ $match: { shopId } }, ...pipeline])
  };
}
