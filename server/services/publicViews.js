// The only shapes of users and shops that leave the server. Listed field by field on purpose.
export const publicUser = (user) => ({ id: String(user._id), name: user.name, email: user.email, role: user.role });

export const publicShop = (shop) =>
  shop
    ? {
        id: String(shop._id),
        name: shop.name,
        category: shop.category,
        phone: shop.phone,
        email: shop.email,
        address: {
          line1: shop.address?.line1 ?? "",
          line2: shop.address?.line2 ?? "",
          city: shop.address?.city ?? "",
          state: shop.address?.state ?? "",
          pincode: shop.address?.pincode ?? ""
        },
        upiId: shop.upiId ?? "",
        upiName: shop.upiName ?? "",
        language: shop.language,
        currency: shop.currency,
        timezone: shop.timezone
      }
    : null;
