import { Router } from "express";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { optionalAuth, requireAuth } from "../middleware/auth";

export const publicRouter = Router();

publicRouter.post("/contact", async (req, res, next) => {
  try {
    const input = z.object({ name: z.string().trim().min(2).max(160), email: z.email(), subject: z.string().trim().max(180).optional(), message: z.string().trim().min(10).max(10000) }).parse(req.body);
    const data = await prisma.$transaction(async (tx) => {
      const message = await tx.contactMessage.create({ data: { ...input, email: input.email.toLowerCase() } });
      await tx.notification.create({ data: { title: "New customer message", message: `${input.name} (${input.email.toLowerCase()}): ${input.subject || "No subject"}`, type: "contact" } });
      return { id: message.id };
    });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});

publicRouter.post("/newsletter", async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.email() }).parse(req.body);
    const data = await prisma.newsletterSubscriber.upsert({ where: { email: email.toLowerCase() }, create: { email: email.toLowerCase() }, update: { isActive: true, unsubscribedAt: null } });
    res.status(201).json({ success: true, data: { id: data.id, subscribed: data.isActive } });
  } catch (error) { next(error); }
});

const pageViewSchema = z.object({ sessionId: z.string().uuid(), path: z.string().trim().min(1).max(500), referrer: z.string().max(1000).optional() });
const eventSchema = z.object({ sessionId: z.string().uuid(), type: z.enum(["product_view", "add_to_cart", "checkout_started", "purchase"]), metadata: z.record(z.string(), z.unknown()).optional() });
async function touchVisitor(sessionId: string, userAgent?: string, ip?: string) {
  const ipHash = ip ? createHash("sha256").update(ip).digest("hex") : undefined;
  return prisma.visitorSession.upsert({ where: { sessionId }, create: { sessionId, userAgent: userAgent?.slice(0, 1000), ipHash }, update: { userAgent: userAgent?.slice(0, 1000), ...(ipHash ? { ipHash } : {}) } });
}
publicRouter.post("/analytics/pageview", async (req, res, next) => {
  try {
    const input = pageViewSchema.parse(req.body);
    const visitor = await touchVisitor(input.sessionId, req.get("user-agent"), req.ip);
    await prisma.pageView.create({ data: { sessionId: visitor.id, path: input.path, referrer: input.referrer } });
    res.status(202).json({ success: true });
  } catch (error) { next(error); }
});
publicRouter.post("/analytics/events", async (req, res, next) => {
  try {
    const input = eventSchema.parse(req.body);
    const visitor = await touchVisitor(input.sessionId, req.get("user-agent"), req.ip);
    await prisma.analyticsEvent.create({ data: { sessionId: visitor.id, type: input.type, metadata: input.metadata as Prisma.InputJsonObject | undefined } });
    res.status(202).json({ success: true });
  } catch (error) { next(error); }
});

publicRouter.get("/account/me", requireAuth("customer"), async (req, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({ where: { id: req.auth!.sub }, select: { id: true, email: true, firstName: true, lastName: true, phone: true } });
    if (!customer) return res.status(404).json({ success: false, message: "Customer account not found" });
    res.json({ success: true, data: customer });
  } catch (error) { next(error); }
});

const checkoutSchema = z.object({
  customerEmail: z.email(),
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(5).max(40),
  line1: z.string().trim().min(3).max(255),
  city: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(2).max(30),
  country: z.string().trim().min(2).max(100),
  method: z.enum(["CASH_ON_DELIVERY", "BANK_TRANSFER"]).default("CASH_ON_DELIVERY"),
  couponCode: z.string().trim().toUpperCase().max(40).optional(),
  items: z.array(z.object({ productId: z.coerce.number().int().positive(), quantity: z.coerce.number().int().positive().max(99) })).min(1).max(50),
});

async function validCoupon(code: string, subtotal: number) {
  const coupon = await prisma.coupon.findUnique({ where: { code } });
  const now = new Date();
  if (!coupon || !coupon.isActive || (coupon.startsAt && coupon.startsAt > now) || (coupon.expiresAt && coupon.expiresAt < now) || (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) || (coupon.minimumSpend && subtotal < Number(coupon.minimumSpend))) return null;
  const discount = Math.min(subtotal, coupon.percentOff ? subtotal * Number(coupon.percentOff) / 100 : Number(coupon.amountOff ?? 0));
  return { coupon, discount: Math.round(discount * 100) / 100 };
}

publicRouter.post("/coupons/validate", async (req, res, next) => {
  try {
    const input = z.object({ code: z.string().trim().toUpperCase().min(3).max(40), subtotal: z.coerce.number().nonnegative() }).parse(req.body);
    const result = await validCoupon(input.code, input.subtotal);
    if (!result) return res.status(400).json({ success: false, message: "This coupon is invalid, expired, or does not meet its minimum spend." });
    res.json({ success: true, data: { code: result.coupon.code, discount: result.discount, subtotal: input.subtotal } });
  } catch (error) { next(error); }
});

publicRouter.post("/orders", optionalAuth, async (req, res, next) => {
  try {
    const input = checkoutSchema.parse(req.body);
    const quantities = new Map<number, number>();
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const order = await prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: [...quantities.keys()] }, status: "ACTIVE" }, include: { inventory: true } });
      if (products.length !== quantities.size) throw new Error("Some items are unavailable. Refresh your bag and try again.");
      const subtotal = products.reduce((sum, product) => sum + Number(product.salePrice ?? product.regularPrice) * quantities.get(product.id)!, 0);
      for (const product of products) {
        const quantity = quantities.get(product.id)!;
        const changed = await tx.inventory.updateMany({ where: { productId: product.id, quantity: { gte: quantity } }, data: { quantity: { decrement: quantity } } });
        if (changed.count !== 1) throw new Error(`INSUFFICIENT_STOCK:${product.name}`);
      }
      const coupon = input.couponCode ? await tx.coupon.findUnique({ where: { code: input.couponCode } }) : null;
      let discount = 0;
      if (input.couponCode) {
        const now = new Date();
        if (!coupon || !coupon.isActive || (coupon.startsAt && coupon.startsAt > now) || (coupon.expiresAt && coupon.expiresAt < now) || (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) || (coupon.minimumSpend && subtotal < Number(coupon.minimumSpend))) throw new Error("INVALID_COUPON");
        discount = Math.round(Math.min(subtotal, coupon.percentOff ? subtotal * Number(coupon.percentOff) / 100 : Number(coupon.amountOff ?? 0)) * 100) / 100;
        const usage = await tx.coupon.updateMany({ where: { id: coupon.id, isActive: true, ...(coupon.usageLimit === null ? {} : { usedCount: { lt: coupon.usageLimit } }) }, data: { usedCount: { increment: 1 } } });
        if (usage.count !== 1) throw new Error("INVALID_COUPON");
      }
      const shipping = subtotal - discount >= 150 ? 0 : 12;
      const total = subtotal - discount + shipping;
      return tx.order.create({
        data: {
          orderNumber: `EL-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`,
          customerId: req.auth?.type === "customer" ? req.auth.sub : null,
          status: "PENDING",
          subtotal: subtotal.toFixed(2),
          discount: discount.toFixed(2),
          shipping: shipping.toFixed(2),
          tax: "0.00",
          total: total.toFixed(2),
          customerEmail: input.customerEmail.toLowerCase(),
          shippingAddress: { fullName: input.fullName, phone: input.phone, line1: input.line1, city: input.city, postalCode: input.postalCode, country: input.country } as Prisma.InputJsonObject,
          items: { create: products.map((product) => ({ productId: product.id, name: product.name, sku: product.sku, unitPrice: Number(product.salePrice ?? product.regularPrice).toFixed(2), quantity: quantities.get(product.id)!, subtotal: (Number(product.salePrice ?? product.regularPrice) * quantities.get(product.id)!).toFixed(2) })) },
          payment: { create: { method: input.method, amount: total.toFixed(2), status: "PENDING" } },
        },
      });
    });
    res.status(201).json({ success: true, data: { orderNumber: order.orderNumber } });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_COUPON") return res.status(400).json({ success: false, message: "This coupon is invalid, expired, or no longer available." });
    if (error instanceof Error && error.message.startsWith("INSUFFICIENT_STOCK:")) return res.status(409).json({ success: false, message: `${error.message.slice("INSUFFICIENT_STOCK:".length)} is no longer available in that quantity.` });
    next(error);
  }
});

publicRouter.get("/account/orders", requireAuth("customer"), async (req, res, next) => {
  try {
    const data = await prisma.order.findMany({ where: { customerId: req.auth!.sub }, include: { items: true, payment: true, shipment: true }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

const addressSchema = z.object({ label: z.string().trim().max(80).optional(), fullName: z.string().trim().min(2).max(160), phone: z.string().trim().min(5).max(40), line1: z.string().trim().min(3).max(255), line2: z.string().trim().max(255).optional(), city: z.string().trim().min(2).max(100), state: z.string().trim().max(100).optional(), postalCode: z.string().trim().min(2).max(30), country: z.string().trim().min(2).max(100), isDefault: z.boolean().default(false) });
publicRouter.get("/account/addresses", requireAuth("customer"), async (req, res, next) => {
  try { const data = await prisma.address.findMany({ where: { customerId: req.auth!.sub }, orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }] }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
publicRouter.post("/account/addresses", requireAuth("customer"), async (req, res, next) => {
  try {
    const input = addressSchema.parse(req.body);
    const data = await prisma.$transaction(async (tx) => {
      if (input.isDefault) await tx.address.updateMany({ where: { customerId: req.auth!.sub }, data: { isDefault: false } });
      return tx.address.create({ data: { ...input, customerId: req.auth!.sub } });
    });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});
publicRouter.patch("/account/addresses/:id", requireAuth("customer"), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const input = addressSchema.partial().parse(req.body);
    const data = await prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, customerId: req.auth!.sub } });
      if (!existing) return null;
      if (input.isDefault) await tx.address.updateMany({ where: { customerId: req.auth!.sub }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: input });
    });
    if (!data) return res.status(404).json({ success: false, message: "Address not found" });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});
publicRouter.delete("/account/addresses/:id", requireAuth("customer"), async (req, res, next) => {
  try {
    const result = await prisma.address.deleteMany({ where: { id: Number(req.params.id), customerId: req.auth!.sub } });
    if (!result.count) return res.status(404).json({ success: false, message: "Address not found" });
    res.json({ success: true });
  } catch (error) { next(error); }
});
publicRouter.patch("/account/profile", requireAuth("customer"), async (req, res, next) => {
  try {
    const input = z.object({ firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().max(80).optional(), phone: z.string().trim().max(40).optional() }).parse(req.body);
    const data = await prisma.customer.update({ where: { id: req.auth!.sub }, data: input, select: { id: true, email: true, firstName: true, lastName: true, phone: true } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

publicRouter.get("/account/wishlist", requireAuth("customer"), async (req, res, next) => {
  try {
    const wishlist = await prisma.wishlist.upsert({ where: { customerId: req.auth!.sub }, create: { customerId: req.auth!.sub }, update: {} });
    const data = await prisma.wishlistItem.findMany({ where: { wishlistId: wishlist.id }, include: { product: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1 }, inventory: true, category: true } } }, orderBy: { createdAt: "desc" } });
    res.json({ success: true, data: data.map((entry) => entry.product) });
  } catch (error) { next(error); }
});
publicRouter.post("/account/wishlist", requireAuth("customer"), async (req, res, next) => {
  try {
    const { productId } = z.object({ productId: z.coerce.number().int().positive() }).parse(req.body);
    const wishlist = await prisma.wishlist.upsert({ where: { customerId: req.auth!.sub }, create: { customerId: req.auth!.sub }, update: {} });
    const data = await prisma.wishlistItem.upsert({ where: { wishlistId_productId: { wishlistId: wishlist.id, productId } }, create: { wishlistId: wishlist.id, productId }, update: {} });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});
publicRouter.delete("/account/wishlist/:productId", requireAuth("customer"), async (req, res, next) => {
  try {
    await prisma.wishlistItem.deleteMany({ where: { productId: Number(req.params.productId), wishlist: { customerId: req.auth!.sub } } });
    res.json({ success: true });
  } catch (error) { next(error); }
});

publicRouter.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, status: "ok", database: "connected" });
  } catch (error) {
    console.error("Database health check failed", error);
    res.status(503).json({ success: false, status: "error", database: "unavailable" });
  }
});

publicRouter.get("/settings", async (_req, res, next) => {
  try {
    const settings = await prisma.storeSetting.findMany({ orderBy: { key: "asc" } });
    res.json({ success: true, data: Object.fromEntries(settings.map((item) => [item.key, item.value])) });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/pages/:slug", async (req, res, next) => {
  try {
    const page = await prisma.page.findFirst({ where: { slug: req.params.slug, isPublished: true }, select: { title: true, slug: true, content: true, seoTitle: true, seoDescription: true, updatedAt: true } });
    if (!page) return res.status(404).json({ success: false, message: "Page not found" });
    res.json({ success: true, data: page });
  } catch (error) { next(error); }
});

publicRouter.get("/blog", async (_req, res, next) => {
  try {
    const data = await prisma.blogPost.findMany({ where: { isPublished: true, publishedAt: { lte: new Date() } }, select: { title: true, slug: true, excerpt: true, featuredImage: true, publishedAt: true, seoTitle: true, seoDescription: true }, orderBy: { publishedAt: "desc" }, take: 100 });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});
publicRouter.get("/blog/:slug", async (req, res, next) => {
  try {
    const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const data = await prisma.blogPost.findFirst({ where: { slug, isPublished: true, publishedAt: { lte: new Date() } } });
    if (!data) return res.status(404).json({ success: false, message: "Journal entry not found" });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

publicRouter.get("/banners", async (req, res, next) => {
  try {
    const position = typeof req.query.position === "string" ? req.query.position : undefined;
    const data = await prisma.banner.findMany({ where: { isActive: true, ...(position ? { position } : {}) }, orderBy: { sortOrder: "asc" } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

publicRouter.get("/homepage", async (_req, res, next) => {
  try {
    const sections = await prisma.homepageSection.findMany({ where: { isVisible: true }, orderBy: { sortOrder: "asc" } });
    res.json({ success: true, data: sections });
  } catch (error) { next(error); }
});

publicRouter.get("/menus/:location", async (req, res, next) => {
  try {
    const location = Array.isArray(req.params.location) ? req.params.location[0] : req.params.location;
    const menu = await prisma.navigationMenu.findUnique({ where: { location }, include: { items: { where: { isEnabled: true }, orderBy: { sortOrder: "asc" } } } });
    res.json({ success: true, data: menu?.isActive ? menu : null });
  } catch (error) { next(error); }
});

publicRouter.get("/themes/active", async (_req, res, next) => {
  try {
    const data = await prisma.theme.findFirst({ where: { isActive: true } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

publicRouter.get("/categories", async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { children: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
    });
    res.json({ success: true, data: categories.filter((category) => !category.parentId) });
  } catch (error) {
    next(error);
  }
});

const productQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
});

publicRouter.get("/products", async (req, res, next) => {
  try {
    const query = productQuerySchema.parse(req.query);
    const category = query.category
      ? await prisma.category.findUnique({ where: { slug: query.category } })
      : null;

    const where = {
      status: "ACTIVE" as const,
      ...(category ? { categoryId: category.id } : {}),
      ...(query.search
        ? { OR: [{ name: { contains: query.search } }, { shortDescription: { contains: query.search } }] }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: { images: { orderBy: { sortOrder: "asc" }, take: 2 }, inventory: true, category: true },
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.product.count({ where }),
    ]);

    res.json({ success: true, data: items, meta: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) } });
  } catch (error) {
    next(error);
  }
});

publicRouter.get("/products/:slug", async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { slug: req.params.slug },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        variants: true,
        inventory: true,
        category: true,
        reviews: { where: { status: "APPROVED" }, include: { customer: { select: { firstName: true, lastName: true } } } },
      },
    });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    res.json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
});

publicRouter.post("/products/:slug/reviews", requireAuth("customer"), async (req, res, next) => {
  try {
    const input = z.object({ rating: z.coerce.number().int().min(1).max(5), title: z.string().trim().max(160).optional(), comment: z.string().trim().min(10).max(4000) }).parse(req.body);
    const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
    const product = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    const purchase = await prisma.orderItem.findFirst({ where: { productId: product.id, order: { customerId: req.auth!.sub, status: { in: ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"] } } }, select: { id: true } });
    if (!purchase) return res.status(403).json({ success: false, message: "A completed purchase is required before reviewing this piece." });
    const data = await prisma.review.create({ data: { ...input, productId: product.id, customerId: req.auth!.sub, verifiedPurchase: true, status: "PENDING" } });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});
