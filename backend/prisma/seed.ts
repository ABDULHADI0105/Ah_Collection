import "dotenv/config";
import { PrismaClient, RoleName } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set before seeding");
  }

  await prisma.role.createMany({
    data: [
      { name: RoleName.SUPER_ADMIN },
      { name: RoleName.ADMIN },
      { name: RoleName.MANAGER },
      { name: RoleName.CUSTOMER },
    ],
    skipDuplicates: true,
  });

  const superAdminRole = await prisma.role.findUniqueOrThrow({
    where: { name: RoleName.SUPER_ADMIN },
  });

  await prisma.adminUser.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      firstName: "Store",
      lastName: "Administrator",
      roleId: superAdminRole.id,
    },
  });

  await prisma.theme.createMany({
    data: [
      { name: "Fashion", slug: "fashion", colors: {}, typography: {} },
      { name: "Cosmetics", slug: "cosmetics", colors: {}, typography: {} },
      { name: "Electronics", slug: "electronics", colors: {}, typography: {} },
      { name: "Furniture", slug: "furniture", colors: {}, typography: {} },
      { name: "General", slug: "general", colors: {}, typography: {}, isActive: true },
    ],
    skipDuplicates: true,
  });

  await prisma.storeSetting.createMany({
    data: [
      { key: "brandName", value: "Premium Commerce" },
      { key: "currency", value: "USD" },
      { key: "timezone", value: "UTC" },
    ],
    skipDuplicates: true,
  });

  const starterCategories = [
    ["Men", "men"],
    ["Women", "women"],
    ["Kids", "kids"],
    ["Cosmetics", "cosmetics"],
    ["Electronics", "electronics"],
    ["Furniture", "furniture"],
    ["Home Accessories", "home-accessories"],
  ] as const;

  for (const [name, slug] of starterCategories) {
    await prisma.category.upsert({
      where: { slug },
      update: {},
      create: { name, slug },
    });
  }

  const women = await prisma.category.findUniqueOrThrow({ where: { slug: "women" } });
  const men = await prisma.category.findUniqueOrThrow({ where: { slug: "men" } });
  const furniture = await prisma.category.findUniqueOrThrow({ where: { slug: "furniture" } });
  const cosmetics = await prisma.category.findUniqueOrThrow({ where: { slug: "cosmetics" } });

  const starterProducts = [
    { name: "Linen Atelier Blazer", slug: "linen-atelier-blazer", sku: "ELN-BLZ-001", regularPrice: "189.00", salePrice: "149.00", brand: "Maison", categoryId: men.id, image: "https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=900&q=85" },
    { name: "Soft Structure Dress", slug: "soft-structure-dress", sku: "ELN-DRS-002", regularPrice: "228.00", brand: "Atelier", categoryId: women.id, image: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=900&q=85" },
    { name: "Form Leather Tote", slug: "form-leather-tote", sku: "ELN-TOT-003", regularPrice: "175.00", brand: "Objects", categoryId: women.id, image: "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=900&q=85" },
    { name: "Everyday Cotton Shirt", slug: "everyday-cotton-shirt", sku: "ELN-SHT-004", regularPrice: "96.00", brand: "Maison", categoryId: men.id, image: "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=900&q=85" },
    { name: "Sculpted Lounge Chair", slug: "sculpted-lounge-chair", sku: "ELN-CHR-005", regularPrice: "640.00", brand: "Forma", categoryId: furniture.id, image: "https://images.unsplash.com/photo-1567538096630-e0c55bd6374c?auto=format&fit=crop&w=900&q=85" },
    { name: "Renewal Face Serum", slug: "renewal-face-serum", sku: "ELN-SRM-006", regularPrice: "84.00", brand: "Botanica", categoryId: cosmetics.id, image: "https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=900&q=85" },
  ] as const;

  for (const [index, product] of starterProducts.entries()) {
    const created = await prisma.product.upsert({
      where: { slug: product.slug },
      update: {},
      create: {
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        shortDescription: "A considered piece from the Élane collection.",
        fullDescription: "Created for everyday use, with refined materials and lasting comfort.",
        regularPrice: product.regularPrice,
        salePrice: "salePrice" in product ? product.salePrice : null,
        brand: product.brand,
        categoryId: product.categoryId,
        status: "ACTIVE",
        isFeatured: index < 4,
        isNewArrival: index < 4,
      },
    });
    const existingImage = await prisma.productImage.findFirst({ where: { productId: created.id } });
    if (existingImage) {
      await prisma.productImage.update({ where: { id: existingImage.id }, data: { url: product.image, altText: product.name } });
    } else {
      await prisma.productImage.create({ data: { productId: created.id, url: product.image, altText: product.name, sortOrder: 0 } });
    }
    await prisma.inventory.upsert({
      where: { productId: created.id },
      update: {},
      create: { productId: created.id, quantity: 24, lowStockThreshold: 5 },
    });
  }

  console.log("Database seed completed");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
