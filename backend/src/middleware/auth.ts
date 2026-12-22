import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

export type AuthPayload = { sub: number; type: "admin" | "customer"; role?: string };

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

export function requireAuth(type?: "admin" | "customer") {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : req.cookies?.accessToken;
    if (!token) return res.status(401).json({ success: false, message: "Authentication required" });

    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET ?? "") as unknown as AuthPayload;
      if (type && payload.type !== type) return res.status(403).json({ success: false, message: "Forbidden" });
      req.auth = payload;
      next();
    } catch {
      res.status(401).json({ success: false, message: "Invalid or expired session" });
    }
  };
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : req.cookies?.accessToken;
  if (token) {
    try { req.auth = jwt.verify(token, process.env.JWT_SECRET ?? "") as unknown as AuthPayload; }
    catch { /* Invalid optional credentials do not block guest checkout. */ }
  }
  next();
}
