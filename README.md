# Premium Commerce Engine

A single-store commerce application with a React storefront, Express API, Prisma ORM, and MySQL-compatible database.

## Requirements

- Node.js 20 or newer
- MySQL 8+ or MariaDB 10.6+

## Configure the database

1. Create the `premium_commerce_engine` database.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` for your environment.
3. From `backend`, generate Prisma Client and apply the committed migrations:

   ```powershell
   npm install
   npm run prisma:generate
   npm run prisma:deploy
   npm run prisma:seed
   ```

The seed uses `ADMIN_EMAIL` and `ADMIN_PASSWORD`; it does not contain a production password.

## Run locally

Use two terminals from the project root:

```powershell
cd backend
npm run dev
```

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite development server proxies `/api` to `http://localhost:5000`.

## Current working areas

- Public product browsing, search, category filtering, product details, cart, and wishlist.
- Customer registration and login, guest or signed-in checkout, stock validation, order creation, account order history, and purchase-gated reviews.
- Admin authentication and product, category, inventory, order, customer, review, coupon, payment, shipping, notification, page, blog, banner, homepage, menu, theme, contact, newsletter, analytics, and store-setting screens.
- Database-backed admin metrics, product/category/order APIs, CMS content, customer addresses and wishlist, verified reviews, contact messages, newsletter subscribers, and persistent store settings.\n- Admin image upload fields use signed Cloudinary uploads when the Cloudinary environment values are configured; image URLs can also be entered directly.

## Build

```powershell
cd backend
npm run build
cd ../frontend
npm run build
```

## API overview

- Public endpoints: `/api/health`, `/api/settings`, `/api/categories`, `/api/products`, `/api/pages/:slug`, `/api/banners`, `/api/orders`.
- Customer endpoints: `/api/auth/customer/*`, `/api/account/me`, `/api/account/orders`, and `/api/products/:slug/reviews`.
- Admin endpoints: `/api/auth/admin/login` and authenticated `/api/admin/*` routes.

The storefront and API remain separate projects. Payment, email, and image service credentials belong in the backend environment only. Optional integration variables are listed in `backend/.env.example`: Cloudinary image uploads need all three `CLOUDINARY_*` values, Stripe payments need `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and email delivery needs the `SMTP_*` values. The active checkout currently supports cash on delivery and bank transfer; Stripe and SMTP credentials are not present in the current local environment.
