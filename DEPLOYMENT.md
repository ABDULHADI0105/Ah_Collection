# Vercel and TiDB Cloud deployment

Deploy this repository as two Vercel projects so the React SPA and Express API each use their existing project directory.

## 1. Prepare TiDB Cloud

Create a dedicated application database named `premium_commerce_engine` in TiDB Cloud and confirm that its SQL user can connect from the public endpoint. Do not use `sys`: TiDB provides it as a built-in system schema. [TiDB system database reference](https://docs.pingcap.com/tidbcloud/database-schema-concepts/)

Add the Vercel egress IP ranges to the TiDB Cloud IP access list if the cluster requires an allowlist. For Dedicated clusters, download the CA certificate from that cluster's TiDB Cloud connection dialog ([TiDB TLS guide](https://docs.pingcap.com/tidbcloud/tidb-cloud-tls-connect-to-dedicated/)). Starter and Essential clusters use Let's Encrypt certificates; use the official ISRG Root X1 certificate when an explicit root CA file is needed ([TiDB root certificate guidance](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/)). Keep the PEM text as an environment value rather than committing it.

The supplied `premium_commerce_engine.sql` is a full MariaDB export containing all 34 application tables, their data, and both Prisma migration records. Import it into the newly created empty `premium_commerce_engine` database using a MySQL client configured for TLS certificate verification. The dump itself has no `CREATE DATABASE`, `USE`, or `DROP` statements, so select the target database in the client. Do not import it into `sys` or a database that already has application tables. The migration checksums in the dump match the repository migration files; after import, `npm run prisma:deploy` should report no pending migrations. Do not run the seed by default because the dump already contains roles, admin/customer accounts, store settings, categories, and product data. The seed is only for an empty database when you are not importing the dump.

From `cmd.exe`, the import command is:

```bat
mysql --host=gateway01.ap-northeast-1.prod.aws.tidbcloud.com --port=4000 --user=YOUR_DB_USER --database=premium_commerce_engine --ssl-mode=VERIFY_IDENTITY --ssl-ca="C:\path\to\tidb-ca.pem" -p < "C:\Users\Abdul Hadi\Downloads\premium_commerce_engine.sql"
```

The `-p` option prompts for the password; do not put it in the command. Use the CA certificate provided for the TiDB cluster. If this database is not empty, stop and inspect it before importing because the dump uses `CREATE TABLE` statements.

## 2. Deploy the backend

1. Import the GitHub repository as a Vercel project.
2. Set **Root Directory** to `backend` and leave framework detection enabled. Vercel detects the Express app exported by `src/index.ts`.
3. Add the backend environment variables listed below for Production, Preview, and Development as needed.
4. Deploy the backend and copy its origin, such as `https://your-api.vercel.app` (no `/api` suffix).

## 3. Deploy the frontend

1. Import the same GitHub repository as a second Vercel project.
2. Set **Root Directory** to `frontend`. Vercel detects Vite; the included `vercel.json` sends React Router routes to `index.html`.
3. Add `VITE_API_BASE_URL` with the backend origin from step 2, for example `https://your-api.vercel.app`.
4. Deploy the frontend and copy its public origin.

## 4. Set backend CORS and redeploy

Set backend `CORS_ORIGIN` to the exact frontend origin, with no path or trailing slash. If you use more than one frontend origin, separate them with commas. Redeploy the backend after changing environment variables.

## Backend environment variables

| Variable | Value |
| --- | --- |
| `DB_HOST` | TiDB Cloud host, e.g. `gateway01.ap-northeast-1.prod.aws.tidbcloud.com` |
| `DB_PORT` | `4000` |
| `DB_USER` | TiDB Cloud SQL username |
| `DB_PASSWORD` | TiDB Cloud SQL password |
| `DB_NAME` | Database name, e.g. `my_project` |
| `DB_CA_CERT` | Full PEM contents of the CA certificate downloaded for this TiDB Cloud cluster |
| `JWT_SECRET` | Long, random secret used to sign sessions |
| `CORS_ORIGIN` | Exact deployed frontend origin, e.g. `https://your-store.vercel.app` |
| `NODE_ENV` | `production` |
| `ADMIN_EMAIL` | Admin email used by the seed script |
| `ADMIN_PASSWORD` | Strong admin password used by the seed script |

The application writes the CA value to the serverless instance's temporary directory and supplies it to Prisma with `sslaccept=strict`. It requires TLS certificate verification and fails fast if TiDB settings are incomplete. Optional Cloudinary, Stripe, and SMTP variables are only needed when those integrations are enabled.

## Local validation

Copy `backend/.env.example` to `backend/.env`, fill in the same DB values and PEM CA contents, then run the build commands in the repository README. For an existing local MySQL server, `DATABASE_URL` remains supported when `DB_HOST` is unset.

Database migrations are not run automatically by Vercel on each deployment. Keep schema changes in the existing Prisma migration history and deploy them deliberately with `npm run prisma:deploy`.
