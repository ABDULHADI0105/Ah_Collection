import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { v2 as cloudinary } from "cloudinary";
import { prisma } from "../config/prisma";
import { requireAuth } from "../middleware/auth";

export const adminRouter = Router();
adminRouter.use(requireAuth("admin"));

adminRouter.post("/uploads/signature", async (_req, res) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return res.status(503).json({ success: false, message: "Cloudinary upload settings are not configured." });
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = "premium-commerce";
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, apiSecret);
  res.json({ success: true, data: { cloudName, apiKey, timestamp, folder, signature } });
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().optional(),
  parentId: z.coerce.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
});

adminRouter.get("/categories", async (_req, res, next) => {
  try {
    const data = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.post("/categories", async (req, res, next) => {
  try {
    const input = categorySchema.parse(req.body);
    const data = await prisma.category.create({ data: input });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.patch("/categories/:id", async (req, res, next) => {
  try {
    const input = categorySchema.partial().parse(req.body);
    const data = await prisma.category.update({ where: { id: Number(req.params.id) }, data: input });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.delete("/categories/:id", async (req, res, next) => {
  try {
    const category = await prisma.category.findUniqueOrThrow({ where: { id: Number(req.params.id) } });
    const data = await prisma.category.update({ where: { id: category.id }, data: { isActive: false } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.get("/orders", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(60, Math.max(1, Number(req.query.limit ?? 20)));
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const where = status ? { status: status as "PENDING" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "REFUNDED" } : {};
    const [data, total] = await Promise.all([
      prisma.order.findMany({ where, include: { items: true, payment: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.order.count({ where }),
    ]);
    res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});

adminRouter.patch("/orders/:id", async (req, res, next) => {
  try {
    const input = z.object({ status: z.enum(["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]) }).parse(req.body);
    const data = await prisma.order.update({ where: { id: Number(req.params.id) }, data: { status: input.status } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.get("/customers", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(60, Math.max(1, Number(req.query.limit ?? 20)));
    const [data, total] = await Promise.all([
      prisma.customer.findMany({ select: { id: true, email: true, firstName: true, lastName: true, phone: true, createdAt: true, _count: { select: { orders: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.customer.count(),
    ]);
    res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});

adminRouter.get("/reviews", async (req, res, next) => {
  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const where = status ? { status: status as "PENDING" | "APPROVED" | "REJECTED" | "REPORTED" } : {};
    const data = await prisma.review.findMany({ where, include: { product: { select: { id: true, name: true, slug: true } }, customer: { select: { id: true, firstName: true, lastName: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.patch("/reviews/:id", async (req, res, next) => {
  try {
    const input = z.object({ status: z.enum(["APPROVED", "REJECTED", "REPORTED"]) }).parse(req.body);
    const data = await prisma.review.update({ where: { id: Number(req.params.id) }, data: { status: input.status } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.get("/coupons", async (_req, res, next) => {
  try {
    const data = await prisma.coupon.findMany({ orderBy: { createdAt: "desc" } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.post("/coupons", async (req, res, next) => {
  try {
    const input = z.object({ code: z.string().trim().min(3).max(40).transform((value) => value.toUpperCase()), description: z.string().optional(), percentOff: z.coerce.number().min(0.01).max(100).optional(), amountOff: z.coerce.number().positive().optional(), usageLimit: z.coerce.number().int().positive().optional() }).refine((value) => Boolean(value.percentOff || value.amountOff), "Enter a percentage or fixed discount").parse(req.body);
    const data = await prisma.coupon.create({ data: { ...input, percentOff: input.percentOff?.toFixed(2), amountOff: input.amountOff?.toFixed(2) } });
    res.status(201).json({ success: true, data });
  } catch (error) { next(error); }
});
adminRouter.patch("/coupons/:id", async (req, res, next) => {
  try {
    const input = z.object({ isActive: z.boolean().optional(), usageLimit: z.coerce.number().int().positive().nullable().optional(), expiresAt: z.coerce.date().nullable().optional() }).refine((value) => Object.keys(value).length > 0).parse(req.body);
    const data = await prisma.coupon.update({ where: { id: Number(req.params.id) }, data: input });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.get("/settings", async (_req, res, next) => {
  try {
    const data = await prisma.storeSetting.findMany({ orderBy: { key: "asc" } });
    res.json({ success: true, data: Object.fromEntries(data.map((setting) => [setting.key, setting.value])) });
  } catch (error) { next(error); }
});

adminRouter.put("/settings", async (req, res, next) => {
  try {
    const input = z.object({ settings: z.record(z.string().min(1).max(100), z.unknown()) }).parse(req.body);
    await prisma.$transaction(input.settings ? Object.entries(input.settings).map(([key, value]) => prisma.storeSetting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } })) : []);
    res.json({ success: true, data: input.settings });
  } catch (error) { next(error); }
});

const pageSchema = z.object({ title: z.string().trim().min(2).max(180), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), content: z.string().min(1), isPublished: z.boolean().default(false), seoTitle: z.string().optional(), seoDescription: z.string().optional() });
adminRouter.get("/pages", async (_req, res, next) => {
  try { const data = await prisma.page.findMany({ orderBy: { updatedAt: "desc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/pages", async (req, res, next) => {
  try { const data = await prisma.page.create({ data: pageSchema.parse(req.body) }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/pages/:id", async (req, res, next) => {
  try { const data = await prisma.page.update({ where: { id: Number(req.params.id) }, data: pageSchema.partial().parse(req.body) }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.delete("/pages/:id", async (req, res, next) => {
  try { const data = await prisma.page.update({ where: { id: Number(req.params.id) }, data: { isPublished: false } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

const bannerSchema = z.object({ title: z.string().trim().min(2).max(180), subtitle: z.string().optional(), imageUrl: z.url(), linkUrl: z.string().optional(), position: z.string().default("hero"), isActive: z.boolean().default(true), sortOrder: z.coerce.number().int().default(0) });
adminRouter.get("/banners", async (_req, res, next) => {
  try { const data = await prisma.banner.findMany({ orderBy: [{ position: "asc" }, { sortOrder: "asc" }] }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/banners", async (req, res, next) => {
  try { const data = await prisma.banner.create({ data: bannerSchema.parse(req.body) }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/banners/:id", async (req, res, next) => {
  try { const data = await prisma.banner.update({ where: { id: Number(req.params.id) }, data: bannerSchema.partial().parse(req.body) }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.delete("/banners/:id", async (req, res, next) => {
  try { const data = await prisma.banner.update({ where: { id: Number(req.params.id) }, data: { isActive: false } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

const homepageSectionSchema = z.object({ key: z.string().trim().min(2).max(80), title: z.string().optional(), subtitle: z.string().optional(), layout: z.string().trim().min(2).max(40).default("grid"), isVisible: z.boolean().default(true), sortOrder: z.coerce.number().int().default(0), content: z.record(z.string(), z.unknown()).optional() });
adminRouter.get("/homepage-sections", async (_req, res, next) => {
  try { const data = await prisma.homepageSection.findMany({ orderBy: { sortOrder: "asc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/homepage-sections", async (req, res, next) => {
  try { const input = homepageSectionSchema.parse(req.body); const data = await prisma.homepageSection.create({ data: { ...input, content: input.content as Prisma.InputJsonValue | undefined } }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/homepage-sections/:id", async (req, res, next) => {
  try { const input = homepageSectionSchema.partial().parse(req.body); const data = await prisma.homepageSection.update({ where: { id: Number(req.params.id) }, data: { ...input, content: input.content as Prisma.InputJsonValue | undefined } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.delete("/homepage-sections/:id", async (req, res, next) => {
  try { const data = await prisma.homepageSection.update({ where: { id: Number(req.params.id) }, data: { isVisible: false } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

const themeSchema = z.object({ name: z.string().trim().min(2).max(100), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), colors: z.record(z.string(), z.unknown()), typography: z.record(z.string(), z.unknown()), isActive: z.boolean().optional() });
adminRouter.get("/themes", async (_req, res, next) => {
  try { const data = await prisma.theme.findMany({ orderBy: { name: "asc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/themes", async (req, res, next) => {
  try { const input = themeSchema.parse(req.body); const data = await prisma.theme.create({ data: { ...input, colors: input.colors as Prisma.InputJsonValue, typography: input.typography as Prisma.InputJsonValue } }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/themes/:id", async (req, res, next) => {
  try {
    const parsed = themeSchema.partial().parse(req.body);
    const input = { ...parsed, colors: parsed.colors as Prisma.InputJsonValue | undefined, typography: parsed.typography as Prisma.InputJsonValue | undefined };
    const themeId = Number(req.params.id);
    if (input.isActive) await prisma.$transaction([prisma.theme.updateMany({ where: { id: { not: themeId } }, data: { isActive: false } }), prisma.theme.update({ where: { id: themeId }, data: input })]);
    else await prisma.theme.update({ where: { id: themeId }, data: input });
    const data = await prisma.theme.findUniqueOrThrow({ where: { id: themeId } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

const menuSchema = z.object({ name: z.string().trim().min(2).max(100), location: z.string().trim().min(2).max(80), isActive: z.boolean().optional() });
adminRouter.get("/menus", async (_req, res, next) => {
  try { const data = await prisma.navigationMenu.findMany({ include: { items: { orderBy: { sortOrder: "asc" } } }, orderBy: { location: "asc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/menus", async (req, res, next) => {
  try { const data = await prisma.navigationMenu.create({ data: menuSchema.parse(req.body) }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/menus/:id", async (req, res, next) => {
  try { const data = await prisma.navigationMenu.update({ where: { id: Number(req.params.id) }, data: menuSchema.partial().parse(req.body) }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
const menuItemSchema = z.object({ label: z.string().trim().min(1).max(100), url: z.string().trim().min(1).max(500), isEnabled: z.boolean().default(true), sortOrder: z.coerce.number().int().default(0), parentId: z.coerce.number().int().positive().nullable().optional() });
adminRouter.post("/menus/:id/items", async (req, res, next) => {
  try { const data = await prisma.navigationItem.create({ data: { ...menuItemSchema.parse(req.body), menuId: Number(req.params.id) } }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/menu-items/:id", async (req, res, next) => {
  try { const data = await prisma.navigationItem.update({ where: { id: Number(req.params.id) }, data: menuItemSchema.partial().parse(req.body) }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.delete("/menu-items/:id", async (req, res, next) => {
  try { await prisma.navigationItem.delete({ where: { id: Number(req.params.id) } }); res.json({ success: true }); }
  catch (error) { next(error); }
});

adminRouter.get("/inventory", async (_req, res, next) => {
  try { const data = await prisma.inventory.findMany({ include: { product: { select: { id: true, name: true, sku: true, status: true, images: { orderBy: { sortOrder: "asc" }, take: 1 } } } }, orderBy: { quantity: "asc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/inventory/:id", async (req, res, next) => {
  try { const input = z.object({ quantity: z.coerce.number().int().nonnegative().optional(), lowStockThreshold: z.coerce.number().int().nonnegative().optional() }).refine((value) => value.quantity !== undefined || value.lowStockThreshold !== undefined).parse(req.body); const data = await prisma.inventory.update({ where: { id: Number(req.params.id) }, data: input }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

adminRouter.get("/payments", async (_req, res, next) => {
  try { const data = await prisma.payment.findMany({ include: { order: { select: { id: true, orderNumber: true, customerEmail: true, total: true } } }, orderBy: { createdAt: "desc" }, take: 200 }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/payments/:id", async (req, res, next) => {
  try { const input = z.object({ status: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]) }).parse(req.body); const data = await prisma.payment.update({ where: { id: Number(req.params.id) }, data: { status: input.status } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

adminRouter.get("/shipments", async (_req, res, next) => {
  try { const data = await prisma.shipment.findMany({ include: { order: { select: { id: true, orderNumber: true, customerEmail: true, status: true } } }, orderBy: { updatedAt: "desc" }, take: 200 }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.put("/shipments/:orderId", async (req, res, next) => {
  try {
    const input = z.object({ carrier: z.string().max(100).optional(), trackingNumber: z.string().max(150).optional(), trackingUrl: z.url().optional(), status: z.enum(["PENDING", "SHIPPED", "DELIVERED", "RETURNED"]).default("PENDING") }).parse(req.body);
    const orderId = Number(req.params.orderId);
    const data = await prisma.shipment.upsert({ where: { orderId }, create: { orderId, ...input, ...(input.status === "SHIPPED" ? { shippedAt: new Date() } : {}), ...(input.status === "DELIVERED" ? { deliveredAt: new Date() } : {}) }, update: { ...input, ...(input.status === "SHIPPED" ? { shippedAt: new Date() } : {}), ...(input.status === "DELIVERED" ? { deliveredAt: new Date() } : {}) } });
    if (input.status === "SHIPPED" || input.status === "DELIVERED") await prisma.order.update({ where: { id: orderId }, data: { status: input.status } });
    res.json({ success: true, data });
  } catch (error) { next(error); }
});

adminRouter.get("/notifications", async (_req, res, next) => {
  try { const data = await prisma.notification.findMany({ orderBy: { createdAt: "desc" }, take: 100 }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/notifications/:id", async (req, res, next) => {
  try { const input = z.object({ isRead: z.boolean() }).parse(req.body); const data = await prisma.notification.update({ where: { id: Number(req.params.id) }, data: input }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

adminRouter.get("/contact-messages", async (_req, res, next) => {
  try { const data = await prisma.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: 200 }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/contact-messages/:id", async (req, res, next) => {
  try { const input = z.object({ status: z.enum(["NEW", "IN_PROGRESS", "RESOLVED", "ARCHIVED"]) }).parse(req.body); const data = await prisma.contactMessage.update({ where: { id: Number(req.params.id) }, data: input }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

adminRouter.get("/newsletter-subscribers", async (_req, res, next) => {
  try { const data = await prisma.newsletterSubscriber.findMany({ orderBy: { createdAt: "desc" }, take: 500 }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/newsletter-subscribers/:id", async (req, res, next) => {
  try { const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body); const data = await prisma.newsletterSubscriber.update({ where: { id: Number(req.params.id) }, data: { isActive, unsubscribedAt: isActive ? null : new Date() } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

const blogSchema = z.object({ title: z.string().trim().min(2).max(180), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), excerpt: z.string().optional(), content: z.string().min(1), featuredImage: z.url().optional(), isPublished: z.boolean().default(false), publishedAt: z.coerce.date().nullable().optional(), seoTitle: z.string().optional(), seoDescription: z.string().optional() });
adminRouter.get("/blog", async (_req, res, next) => {
  try { const data = await prisma.blogPost.findMany({ orderBy: { updatedAt: "desc" } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.post("/blog", async (req, res, next) => {
  try { const input = blogSchema.parse(req.body); const data = await prisma.blogPost.create({ data: { ...input, publishedAt: input.isPublished ? input.publishedAt ?? new Date() : null } }); res.status(201).json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.patch("/blog/:id", async (req, res, next) => {
  try { const input = blogSchema.partial().parse(req.body); const data = await prisma.blogPost.update({ where: { id: Number(req.params.id) }, data: { ...input, ...(input.isPublished === true && !input.publishedAt ? { publishedAt: new Date() } : {}), ...(input.isPublished === false ? { publishedAt: null } : {}) } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});
adminRouter.delete("/blog/:id", async (req, res, next) => {
  try { const data = await prisma.blogPost.update({ where: { id: Number(req.params.id) }, data: { isPublished: false, publishedAt: null } }); res.json({ success: true, data }); }
  catch (error) { next(error); }
});

const productSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  sku: z.string().trim().min(1).max(80),
  shortDescription: z.string().optional(),
  fullDescription: z.string().optional(),
  regularPrice: z.coerce.number().positive(),
  salePrice: z.coerce.number().positive().nullable().optional(),
  costPrice: z.coerce.number().positive().nullable().optional(),
  categoryId: z.coerce.number().int().positive(),
  brand: z.string().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).default("DRAFT"),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isBestSeller: z.boolean().default(false),
  imageUrl: z.url().optional(),
  quantity: z.coerce.number().int().nonnegative().optional(),
});

adminRouter.get("/analytics", async (req, res, next) => {
  try {
    const range = z.enum(["today", "yesterday", "7d", "30d", "month", "year"]).catch("30d").parse(req.query.range);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start = new Date(today);
    if (range === "yesterday") start.setDate(start.getDate() - 1);
    else if (range === "7d") start.setDate(start.getDate() - 6);
    else if (range === "30d") start.setDate(start.getDate() - 29);
    else if (range === "month") start.setDate(1);
    else if (range === "year") { start.setMonth(0, 1); }
    else if (range === "today") { /* start already marks today's midnight */ }
    const end = range === "yesterday" ? today : undefined;
    const dateFilter = { gte: start, ...(end ? { lt: end } : {}) };
    const orderWhere: Prisma.OrderWhereInput = { createdAt: dateFilter, status: { notIn: ["CANCELLED", "REFUNDED"] } };
    const [revenue, orders, customers, newCustomers, products, lowStock, outOfStock, sessions, pageViews, ordersForChart, sessionsForChart, statusCounts, eventCounts] = await Promise.all([
      prisma.order.aggregate({ _sum: { total: true }, where: orderWhere }),
      prisma.order.count({ where: { createdAt: dateFilter } }),
      prisma.customer.count(),
      prisma.customer.count({ where: { createdAt: dateFilter } }),
      prisma.product.count({ where: { status: "ACTIVE" } }),
      prisma.inventory.count({ where: { quantity: { lte: 5, gt: 0 } } }),
      prisma.inventory.count({ where: { quantity: 0 } }),
      prisma.visitorSession.count({ where: { createdAt: dateFilter } }),
      prisma.pageView.count({ where: { createdAt: dateFilter } }),
      prisma.order.findMany({ where: orderWhere, select: { createdAt: true, total: true } }),
      prisma.visitorSession.findMany({ where: { createdAt: dateFilter }, select: { createdAt: true } }),
      prisma.order.groupBy({ by: ["status"], where: { createdAt: dateFilter }, _count: { _all: true } }),
      prisma.analyticsEvent.groupBy({ by: ["type"], where: { createdAt: dateFilter }, _count: { _all: true } }),
    ]);
    const salesByDate = new Map<string, { revenue: number; orders: number }>();
    for (const order of ordersForChart) { const day = order.createdAt.toISOString().slice(0, 10); const current = salesByDate.get(day) ?? { revenue: 0, orders: 0 }; current.revenue += Number(order.total); current.orders++; salesByDate.set(day, current); }
    const visitorsByDate = new Map<string, number>();
    for (const session of sessionsForChart) { const day = session.createdAt.toISOString().slice(0, 10); visitorsByDate.set(day, (visitorsByDate.get(day) ?? 0) + 1); }
    const totalRevenue = Number(revenue._sum?.total ?? 0);
    const statusMap = Object.fromEntries(statusCounts.map((item) => [item.status, item._count._all]));
    const events = Object.fromEntries(eventCounts.map((item) => [item.type, item._count._all]));
    res.json({
      success: true,
      data: {
        range,
        revenue: totalRevenue,
        orders,
        customers,
        newCustomers,
        products,
        lowStock,
        outOfStock,
        visitors: sessions,
        pageViews,
        conversionRate: sessions ? Number(((events.purchase ?? 0) / sessions * 100).toFixed(2)) : 0,
        averageOrderValue: orders ? Number((totalRevenue / orders).toFixed(2)) : 0,
        pendingOrders: statusMap.PENDING ?? 0,
        completedOrders: statusMap.DELIVERED ?? 0,
        cancelledOrders: statusMap.CANCELLED ?? 0,
        events,
        dailySales: [...salesByDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, ...values })),
        dailyVisitors: [...visitorsByDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, visitors]) => ({ date, visitors })),
      },
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/products", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(60, Math.max(1, Number(req.query.limit ?? 20)));
    const [data, total] = await Promise.all([
      prisma.product.findMany({ include: { category: true, inventory: true, images: true }, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "desc" } }),
      prisma.product.count(),
    ]);
    res.json({ success: true, data, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/products", async (req, res, next) => {
  try {
    const input = productSchema.parse(req.body);
    const { imageUrl, quantity, ...productData } = input;
    const product = await prisma.product.create({
      data: {
        ...productData,
        regularPrice: input.regularPrice.toFixed(2),
        salePrice: input.salePrice?.toFixed(2),
        costPrice: input.costPrice?.toFixed(2),
        inventory: { create: { quantity: quantity ?? 0 } },
        ...(imageUrl ? { images: { create: { url: imageUrl, altText: input.name, sortOrder: 0 } } } : {}),
      },
      include: { category: true, inventory: true, images: true },
    });
    res.status(201).json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/products/:id", async (req, res, next) => {
  try {
    const input = productSchema.partial().parse(req.body);
    const { imageUrl, quantity, ...productData } = input;
    const product = await prisma.product.update({
      where: { id: Number(req.params.id) },
      data: {
        ...productData,
        regularPrice: input.regularPrice?.toFixed(2),
        salePrice: input.salePrice?.toFixed(2),
        costPrice: input.costPrice?.toFixed(2),
      },
    });
    if (quantity !== undefined) await prisma.inventory.upsert({ where: { productId: product.id }, create: { productId: product.id, quantity }, update: { quantity } });
    if (imageUrl) {
      const existingImage = await prisma.productImage.findFirst({ where: { productId: product.id }, orderBy: { sortOrder: "asc" } });
      if (existingImage) await prisma.productImage.update({ where: { id: existingImage.id }, data: { url: imageUrl, altText: product.name } });
      else await prisma.productImage.create({ data: { productId: product.id, url: imageUrl, altText: product.name, sortOrder: 0 } });
    }
    res.json({ success: true, data: product });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/products/:id", async (req, res, next) => {
  try {
    await prisma.product.update({ where: { id: Number(req.params.id) }, data: { status: "ARCHIVED" } });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});
