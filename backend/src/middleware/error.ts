import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export function notFound(req: Request, res: Response) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    return res.status(400).json({ success: false, message: "Invalid request", errors: error.issues });
  }

  const message = error instanceof Error ? error.message : "Internal server error";
  console.error(error);
  return res.status(500).json({ success: false, message });
}
