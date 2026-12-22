import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function buildDatasourceUrl() {
  const host = process.env.DB_HOST;
  if (!host) return process.env.DATABASE_URL;

  const port = process.env.DB_PORT;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;
  const ca = process.env.DB_CA_CERT;
  const missing = [
    ["DB_PORT", port],
    ["DB_USER", user],
    ["DB_PASSWORD", password],
    ["DB_NAME", database],
    ["DB_CA_CERT", ca],
  ].filter(([, value]) => value === undefined || value === "").map(([name]) => name);

  if (missing.length) throw new Error(`Missing database environment variables: ${missing.join(", ")}`);

  const caPath = join(tmpdir(), `tidb-cloud-ca-${process.pid}.pem`);
  writeFileSync(caPath, ca!.replace(/\\n/g, "\n"), { mode: 0o600 });

  const url = new URL(`mysql://${encodeURIComponent(user!)}:${encodeURIComponent(password!)}@${host}:${port}/${encodeURIComponent(database!)}`);
  url.searchParams.set("sslcert", caPath);
  url.searchParams.set("sslaccept", "strict");
  url.searchParams.set("connection_limit", "5");
  url.searchParams.set("connect_timeout", "10");
  return url.toString();
}
