import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../config/prisma";

export const authRouter = Router();

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

authRouter.post("/admin/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const admin = await prisma.adminUser.findUnique({
      where: { email: input.email.toLowerCase() },
      include: { role: true },
    });
    if (!admin || !admin.isActive || !(await bcrypt.compare(input.password, admin.passwordHash))) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    const token = jwt.sign(
      { sub: admin.id, type: "admin", role: admin.role.name },
      process.env.JWT_SECRET ?? "",
      { expiresIn: "7d" },
    );
    res.cookie("accessToken", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.json({ success: true, data: { token, user: { id: admin.id, email: admin.email, firstName: admin.firstName, role: admin.role.name } } });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/customer/register", async (req, res, next) => {
  try {
    const input = z.object({
      email: z.email(),
      password: z.string().min(8),
      firstName: z.string().trim().min(1).max(80),
      lastName: z.string().trim().max(80).optional(),
    }).parse(req.body);

    const existing = await prisma.customer.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) return res.status(409).json({ success: false, message: "Email already registered" });

    const role = await prisma.role.findUniqueOrThrow({ where: { name: "CUSTOMER" } });
    const customer = await prisma.customer.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: await bcrypt.hash(input.password, 12),
        firstName: input.firstName,
        lastName: input.lastName,
        roleId: role.id,
      },
    });
    await prisma.wishlist.create({ data: { customerId: customer.id } });

    const token = jwt.sign({ sub: customer.id, type: "customer" }, process.env.JWT_SECRET ?? "", { expiresIn: "7d" });
    res.cookie("accessToken", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.status(201).json({ success: true, data: { token, user: { id: customer.id, email: customer.email, firstName: customer.firstName } } });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/customer/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const customer = await prisma.customer.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!customer || !(await bcrypt.compare(input.password, customer.passwordHash))) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }
    const token = jwt.sign({ sub: customer.id, type: "customer" }, process.env.JWT_SECRET ?? "", { expiresIn: "7d" });
    res.cookie("accessToken", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.json({ success: true, data: { token, user: { id: customer.id, email: customer.email, firstName: customer.firstName } } });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie("accessToken");
  res.json({ success: true });
});
