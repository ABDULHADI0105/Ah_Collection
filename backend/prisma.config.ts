import "dotenv/config";
import { defineConfig } from "prisma/config";
import { buildDatasourceUrl } from "./src/config/datasourceUrl";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  engine: "classic",
  datasource: { url: buildDatasourceUrl() ?? "" },
});
