import { PrismaClient } from "@prisma/client";
import { buildDatasourceUrl } from "./datasourceUrl";

const datasourceUrl = buildDatasourceUrl();
if (!datasourceUrl) throw new Error("Set DB_HOST and the DB_* variables, or provide DATABASE_URL.");

export const prisma = new PrismaClient({ datasourceUrl });
