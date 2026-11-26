import { Router } from "express";
import { publicShop } from "../services/publicViews.js";
import { validateShop } from "../validation/validateShop.js";

/** Only "my shop": no route takes a shop id, so one shop cannot be addressed from another account. */
export function createShopRouter({ User, Shop, authenticate }) {
  const router = Router();
  router.use(authenticate);

  router.get("/me", (req, res) => {
    if (!req.auth.shop) return res.status(404).json({ success: false, code: "SHOP_REQUIRED", error: "No shop has been set up yet." });
    res.json({ success: true, shop: publicShop(req.auth.shop) });
  });

  // Creates the shop during onboarding, or replaces its editable details afterwards.
  router.put("/me", async (req, res) => {
    const { user, shopId, role } = req.auth;
    if (role !== "owner") return res.status(403).json({ success: false, error: "Only the shop owner can change shop details." });
    const input = validateShop(req.body);
    if (!input.ok) return res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields: input.errors });

    if (shopId) {
      const shop = await Shop.findOneAndUpdate({ _id: shopId }, input.value, { returnDocument: "after", runValidators: true });
      return res.json({ success: true, shop: publicShop(shop) });
    }

    const shop = await Shop.create({ ...input.value, ownerId: user._id });
    // Link only if the user still has no shop (two quick submissions must not create two).
    const linked = await User.updateOne({ _id: user._id, shopId: null }, { shopId: shop._id });
    if (linked.matchedCount === 0) {
      await Shop.deleteOne({ _id: shop._id }); // just created, nothing refers to it
      return res.status(409).json({ success: false, error: "Your shop is already set up. Reload the page." });
    }
    res.status(201).json({ success: true, shop: publicShop(shop) });
  });

  return router;
}
