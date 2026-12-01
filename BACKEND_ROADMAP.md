# SPAR Promo Approval System — Backend Implementation Roadmap & UI Gap Audit

> **Scope**: Full audit comparing every frontend page/component (`frontend/src/**`) against the current backend (`backend/src/**` & `backend/prisma/schema.prisma`) to document everything required to make the backend production-complete and fully aligned with the UI.

---

## Executive Summary

The frontend UI is feature-rich across all 5 roles (`STAFF`, `HEAD`, `MARKETING`, `ADMIN`, `MASTER_DATA`), and the backend already provides working Express routes for auth, promo workflows, line-level/type-level Head review, Excel/PDF exports, notifications, and audit logs. However, **all runtime persistence currently runs on an in-memory store (`dbStore.ts`) + JSON snapshot (`storePersistence.ts`)**, several UI controls are **local-only stubs or hardcoded placeholders**, and a few **UI-to-backend data contracts drop extended fields** or lack scalable endpoints.

| Priority | Category | Key Gaps Found |
|---|---|---|
| **P0 — Critical** | Database & Data Integrity | `PrismaClient` is unused anywhere in `src/services`; `PromoEntry` 51-column fields are dropped on save; `PromoType` enum mismatch (`SPECIAL_PROMOTION` vs `INSTORE_SPECIAL`) |
| **P1 — High** | Missing Endpoints Needed by Existing UI | Batch export (`Export All` alert stub), `PromoLines` server-side endpoint, `MasterData` real catalog & CRUD/sync APIs, `Settings` user preferences & change-password |
| **P2 — Medium** | Auth, Integrations & Notifications | `rememberMe` & `Forgot password?` flow, Microsoft Fabric domain sync, Sales/Product Master resilience, SMTP email notifications |
| **P3 — Hardening** | Security, Concurrency & Scale | Login rate limiting, JWT revocation on logout, optimistic locking via `PromoList.version`, paginated/filterable Audit & Promo endpoints |

---

## 1. P0 — Critical: Database Persistence & Schema Alignment

### 1.1 Replace In-Memory `dbStore` with PostgreSQL + Prisma
- **Current state**:
  - `backend/src/config/prisma.ts` instantiates `PrismaClient`, and `backend/prisma/schema.prisma` defines 10 PostgreSQL models (`Department`, `Role`, `User`, `UserRoleMapping`, `Product`, `PromoList`, `PromoLine`, `Approval`, `Notification`, `AuditLog`).
  - **None of the backend services import `prisma`**. All reads/writes go to the in-memory `dbStore` singleton (`backend/src/data/dbStore.ts`) persisted via `backend/src/data/storePersistence.ts` to `backend/data/store-snapshot.json`.
- **Required backend work**:
  1. Refactor `dbStore` methods (or replace with repository/service modules) to query/mutate PostgreSQL via `prisma` using atomic `$transaction` blocks for workflow transitions (`submitPromoList`, `approvePromoList`, `rejectPromoList`, `reviewPromoListLines`, `typeReviewService`).
  2. Port `backend/prisma/seed.ts` to remain idempotent for initial departments, roles, users, and promo types, and remove/retire `storePersistence.ts` for production mode.

### 1.2 Update `backend/prisma/schema.prisma` for Missing Fields Used by the Backend/UI
The current `dbStore` and frontend already rely on fields that **do not exist** in `schema.prisma`:

| Model | Missing Fields in `schema.prisma` | Used In |
|---|---|---|
| `PromoList` | `rejectionReason String?` | `PromoEntry.tsx`, `PromoCalendar.tsx`, `dbStore.ts` |
| `PromoLine` | `headComment String?`, `headDecision String?` (`APPROVED` / `REJECTED`) | `HeadReview.tsx`, `PromoTypeReview.tsx`, `dbStore.ts` |
| `PromoLine` | Extended 51-column Special Promo fields (`supDisc`, `sparDisc`, `normalMargin`, `salesIncreasePct`, `previousMonth`, `lastYear`, `avg3Months`, `salesNet`, `tabloid`, `outlets`, `food`, `promo`, `from`, `to`, `days`, `statusText`) | `PromoEntry.tsx`, `exportService.ts` |
| `Product` | `dcCode String?`, `departmentName String?`, `subDepartment String?`, `productClass String?`, `segment String?`, `brand String?`, `supplierName String?`, `supplierCode String?`, `caseSize Int?` | `productMaster.service.ts`, `PromoEntry.tsx` |
| `Notification` | `readAt DateTime?`, plus `NotificationType` values `PROMO_SUBMITTED`, `PROMO_REJECTED`, `PROMO_APPROVED`, `PROMO_REOPENED` | `NotificationBell.tsx`, `notificationService.ts` |
| `User` | Notification preference fields (`inAppAlerts Boolean @default(true)`, `emailAlerts Boolean @default(true)`) | `Settings.tsx` |
| `PromoTypeConfig` (new table) | `code`, `name`, `description`, `active` (replaces hardcoded `dbStore.findPromoTypes()`) | `MasterData.tsx`, `promoTypeController.ts` |

### 1.3 Stop Dropping 51-Column Promo Line Fields on Save/Submit
- **Current state**:
  - `PromoEntry.tsx` (`handleSaveDraft` / `handleSubmitToHead`) only submits 12 fields per line (`productId`, `promoPrice`, `dealCost`, `scanDiscount`, `fundingMechanism`, `rebateAmount`, `estimatedVolume`, `mechanic`, `displayType`, `featurePosition`, `coopSupport`, `notes`).
  - `promoListController.ts` (`promoLineInputSchema`) and `dbStore.ts` only accept and store those 12 fields.
  - When a saved draft is reopened, `PromoEntry.tsx` (lines 2327–2369) falls back to hardcoded constants (`nmrp || 400`, `normalMargin || 0.15`, `supDisc ?? 5`, `sparDisc ?? 5`, `previousMonth ?? 340`, `lastYear ?? 310`, `avg3Months ?? 350`, `salesNet ?? 11434`, `salesIncreasePct ?? 15`).
- **Required backend work**:
  1. Expand `promoLineInputSchema` (`backend/src/controllers/promoListController.ts`), `promoService.ts`, `dbStore.ts` / Prisma `PromoLine`, and `calculationService.ts` to accept, validate, calculate, and persist all Special Promo pricing/discount/sales/tabloid/outlet fields.
  2. Return stored (not fallback) values on `GET /api/promo-lists/:id`, `GET /api/head-review/:id`, `GET /api/approved-promos/:id`, and in `exportService.ts` (`fillSpecialPromoExcel`).

### 1.4 Fix `PromoType` Enum Mismatch (`SPECIAL_PROMOTION` vs `INSTORE_SPECIAL`)
- **Current state**:
  - Backend (`schema.prisma`, `dbStore.ts:937`) defines `INSTORE_SPECIAL` (`In-Store Special`).
  - `Dashboard.tsx` (`typeFilter` dropdown) sends `SPECIAL_PROMOTION`, which matches zero backend records.
- **Required work**:
  - Populate the `Dashboard.tsx` filter dynamically from `GET /api/promo-types` (matching `ApprovedPromos.tsx`) or align `INSTORE_SPECIAL` across frontend & backend.

---

## 2. P1 — High: Missing Backend Endpoints for Existing UI Features

### 2.1 Approved Promos — Batch Export (`ApprovedPromos.tsx`)
- **UI location**: `frontend/src/pages/ApprovedPromos.tsx` line 715 (`Export All (Upcoming)` button currently calls `alert('Batch export to Excel and PDF will be implemented in the Export phase.')`).
- **Required backend work**:
  - Add `GET /api/approved-promos/export/batch` (or `POST /api/approved-promos/export/batch`) supporting the same filters (`search`, `departmentId`, `promoType`, `startDate`, `endDate`, or explicit `promoIds[]`) and `format=excel|pdf|zip`:
    - **Excel**: Multi-sheet or consolidated master workbook via `ExcelJS`.
    - **PDF**: Combined multi-campaign PDF report via `PDFKit` (or ZIP archive of individual reports).
  - Enforce `validateExportPermission` (Marketing sees `APPROVED` only; Staff/Head scoped to own department).

### 2.2 Approved Promo Lines — Dedicated Server-Side Endpoint (`PromoLines.tsx`)
- **UI location**: `frontend/src/pages/PromoLines.tsx` (`fetchAllApprovedPromos()` currently loops through `/api/approved-promos?page=1..N&pageSize=100` in the browser and flattens all lines client-side).
- **Required backend work**:
  - Add `GET /api/approved-promos/lines` supporting:
    - Query params: `search`, `departmentId`, `promoType`, `startDate`, `endDate`, `page`, `pageSize`, `sortBy`, `sortOrder`.
    - Role access: `MARKETING`, `MASTER_DATA`, `ADMIN` (plus department-scoped `STAFF` / `HEAD` if enabled).
  - Add `GET /api/approved-promos/lines/export/csv` (or `excel`) so large exports happen server-side rather than only exporting loaded rows in the browser.

### 2.3 Master Data — Live Metrics, Catalog CRUD, Promo Types & Sync (`MasterData.tsx`)
- **UI location**: `frontend/src/pages/MasterData.tsx` currently displays **hardcoded static metrics** (`1,248` Active SKU Catalog, `5` Promotional Mechanisms, `24` Retail Categories) and static integration badges (`Configured`, `5 Active Types`, `Live Read Access`) with zero API calls.
- **Required backend work**:
  1. **Catalog Summary Endpoint**: `GET /api/master-data/summary` returning real counts:
     - Active/total SKUs (`products`), active promo mechanisms (`promo_types`), distinct retail categories/sub-departments, and live integration statuses (`productMaster`, `sales`, `fabric`).
  2. **Product Master CRUD & Bulk Import** (`MASTER_DATA` & `ADMIN`):
     - `POST /api/products` — create SKU
     - `PUT / PATCH /api/products/:id` — edit base cost, retail price, VAT rate, UOM, category, DC code
     - `PATCH /api/products/:id/status` — activate/deactivate SKU
     - `POST /api/products/import` — bulk CSV/Excel SKU & base price import
     - `POST /api/products/sync` — trigger on-demand sync from external Product Master API (`:8001`) or Fabric into local catalog
  3. **Promo Type Management** (`MASTER_DATA` & `ADMIN`):
     - Move `findPromoTypes()` out of hardcoded `dbStore.ts` into DB table `promo_types`.
     - Add `POST /api/promo-types`, `PUT / PATCH /api/promo-types/:code`, `PATCH /api/promo-types/:code/status`.

### 2.4 Settings — User Preferences & Password Management (`Settings.tsx`)
- **UI location**: `frontend/src/pages/Settings.tsx` has interactive toggles (`inAppAlerts`, `emailAlerts`) and a `Save Preferences` button that only updates local React state.
- **Required backend work**:
  1. `GET /api/users/me/preferences` and `PATCH /api/users/me/preferences` — persist `inAppAlerts`, `emailAlerts`, and optional UI preferences per user.
  2. `POST /api/auth/change-password` — allow authenticated users (`STAFF`, `HEAD`, `MARKETING`, `ADMIN`, `MASTER_DATA`) to update their own password (`currentPassword`, `newPassword`) with bcrypt verification and audit logging.
  3. Update `UsersDepartments` / `Settings` to reflect preference state when loading the user profile (`GET /api/auth/me`).

### 2.5 Promo Entry — Direct Special Excel Endpoint Validation (`PromoEntry.tsx`)
- **UI location**: `PromoEntry.tsx` (`Download as Special Promo Excel` → `POST /api/promos/fill-special-excel`).
- **Required backend work**:
  - In `exportController.ts` (`fillSpecialPromoExcelDirect`), require or validate `fromDate` / `toDate` instead of defaulting to hardcoded `'2026-10-01'` / `'2026-10-30'`.
  - Validate that requested lines belong to products within the user's department (for `STAFF`) and log an audit event for bulk/direct Excel exports.

---

## 3. P2 — Medium: Authentication, External Integrations & Notifications

### 3.1 Authentication Enhancements (`Login.tsx`)
- **Remember Me (`rememberMe` checkbox)**:
  - `Login.tsx` ("Keep me authenticated for 24 hours") keeps `rememberMe` in local state only and never sends it to `POST /api/auth/login`.
  - **Backend**: Accept `rememberMe?: boolean` in `POST /api/auth/login` (e.g., `24h` when `true`, `2h` or session-scoped when `false`) and return `expiresAt` in the login payload.
- **Forgot Password (`#admin-contact` dead link)**:
  - **Backend**: Add `POST /api/auth/forgot-password` (rate-limited) that logs an audit event and creates an `ACTION_REQUIRED` notification for `ADMIN` users (or sends an email reset token if SMTP is configured), instead of leaving `#admin-contact` as a dead anchor.

### 3.2 Microsoft Fabric Integration Beyond Schema Explorer (`fabricRoutes.ts` & `fabric.client.ts`)
- **Current state**:
  - `backend/src/routes/fabricRoutes.ts` exposes 4 read-only explorer endpoints (`/api/fabric/status`, `/tables`, `/tables/:schema/:table/columns`, `/tables/:schema/:table/preview`) restricted to `ADMIN` and `MASTER_DATA`.
  - There is **no frontend UI** calling `/api/fabric/*`, and **no domain queries** pulling data from Fabric into `ProductMaster`, `Sales`, or `MasterData`.
- **Required backend work**:
  1. Define typed Fabric query services (e.g., `fabricSalesRepository.ts`, `fabricProductRepository.ts`) using parameterized queries (`fabricClient.query`) for historical POS sales, store stock-on-hand, and category hierarchy if Fabric replaces or supplements ports `8000`/`8001`.
  2. Add a Fabric sync/status endpoint consumed by `MasterData.tsx` so Master Data & Admin users can inspect connection status and trigger controlled catalog/sales refreshes.

### 3.3 External Product Master & POS Sales API Resilience (`PromoEntry.tsx`)
- **Current state**:
  - `salesService.getProductSalesSummary()` returns `null` when the Sales API (`:8000`) is unreachable or has no rows, and `PromoEntry.tsx` silently substitutes hardcoded placeholder numbers (`340`, `310`, `350`, `11434`).
  - `productMasterService.searchProducts()` silently falls back to local seed products on error without indicating degraded/offline mode.
- **Required backend work**:
  1. Return structured metadata (`source: 'live' | 'cache' | 'unavailable'`, `syncedAt`) from `/api/products/search` and `/api/sales/product/:code` so the UI knows whether figures are live ERP/POS values vs cached/unavailable.
  2. Add server-side caching (TTL cache or DB-backed `product_sales_cache` table) for Sales API lookups to speed up Excel imports (`importProgress` in `PromoEntry.tsx` currently queries row-by-row).
  3. Add a batch sales endpoint `POST /api/sales/products/batch` so multi-row Excel uploads in `PromoEntry.tsx` do not trigger N sequential HTTP round-trips.

### 3.4 Email Notification Delivery (`Settings.tsx` & `notificationService.ts`)
- **Current state**:
  - `Settings.tsx` advertises *"Email and in-app notifications for pending Head reviews and marketing release events"*, but `notificationService.ts` only creates in-app records in `dbStore`.
- **Required backend work**:
  - Add an async email dispatcher (e.g., Nodemailer / Microsoft Graph / SendGrid) triggered on `PROMO_SUBMITTED`, `PROMO_APPROVED`, and `PROMO_REJECTED`, respecting each user's `emailAlerts` preference.

---

## 4. P3 — Security, Concurrency & Operational Hardening

### 4.1 Security Middleware & Token Lifecycle (`server.ts`, `app.ts`, `authRoutes.ts`)
- Add `helmet` security headers and `express-rate-limit` (strict rate limit on `POST /api/auth/login` and `POST /api/auth/forgot-password`).
- Implement token revocation / session table (`POST /api/auth/logout` currently only logs an audit entry; the JWT stays valid until expiry).
- Enforce `CORS_ORIGIN` as an allowlist array in `app.ts` and validate `JWT_SECRET` strength in production (`NODE_ENV=production`).

### 4.2 Concurrency & Optimistic Locking on Approvals
- **Current state**: `PromoList.version` increments on resubmit/reopen, but `PUT /api/promo-lists/:id`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/reject`, and `POST /api/head-review/by-type/review` do not verify `expectedVersion`.
- **Required backend work**:
  - Check `version` inside a DB transaction when updating, submitting, approving, or rejecting so a Head cannot accidentally approve an outdated draft while Staff is editing or resubmitting.

### 4.3 Scalable Pagination & Filtering for `Audit` and `PromoLists`
- **`GET /api/audit`**: Currently accepts only `limit` (`max 100`) and returns all logs in a single array (`Audit.tsx`). Add `page`, `pageSize`, `action`, `entityType`, `performedById`, `dateFrom`, `dateTo`, and `search` filters + CSV export (`GET /api/audit/export`).
- **`GET /api/promo-lists`**: Currently returns all matching lists with full `promoLines` attached (`promoService.ts:17`). Add optional `includeLines=false` / pagination for `PromoCalendar.tsx` and `QuickSearch.tsx` so calendar/search payloads stay lightweight as promo counts grow.

### 4.4 Error Handling & Validation Consistency
- **Head Review Error Feedback**: Replace browser `alert(msg)` in `HeadReview.tsx:210` after ensuring backend `/api/approvals/:id/approve` and `/api/head-review/by-type/review` return consistent `{ success: false, message, code }` JSON payloads.
- **Health Check Expansion**: `GET /api/health` should also verify PostgreSQL connectivity (`SELECT 1` via Prisma) alongside `GET /api/health/integrations` (`productMaster`, `sales`, `fabric`).

---

## 5. Endpoint Gap Summary Matrix

| Frontend Page | UI Action / Feature | Current Backend Status | Target Backend Endpoint / Work |
|---|---|---|---|
| **All Pages** | Data persistence across deploys | In-memory `dbStore` + JSON file | Migrate all services to PostgreSQL via `prisma` |
| **Dashboard** | Promo type dropdown (`SPECIAL_PROMOTION`) | Backend uses `INSTORE_SPECIAL` | Align enum / load from `GET /api/promo-types` |
| **Promo Entry** | Save / Reload 51-col Special Promo lines | Drops ~39 fields; UI falls back to fake defaults | Persist full line metrics & sales snapshot in `PromoLine` |
| **Promo Entry** | Excel multi-row Sales lookup | 1 API call per SKU row | `POST /api/sales/products/batch` + TTL cache |
| **Promo Entry** | Direct Special Excel export | Hardcoded fallback dates `'2026-10-01'` | Require/validate dates + dept scope + audit log |
| **Approved Promos** | `Export All (Upcoming)` button | `alert(...)` stub only | `GET / POST /api/approved-promos/export/batch` |
| **List (`PromoLines`)** | Cross-promo approved SKU table | Fetches all pages client-side | `GET /api/approved-promos/lines` + server CSV export |
| **Master Data** | Catalog KPIs & Integration status | Hardcoded `1,248` / `5` / `24` | `GET /api/master-data/summary` |
| **Master Data** | Product & Promo Type management | Read-only `/products`, hardcoded `/promo-types` | Product & PromoType CRUD + bulk import + Fabric/PM sync |
| **Fabric (Admin/MD)** | Fabric Warehouse integration | Explorer routes exist; no domain sync or UI | Domain queries + sync endpoints for sales/products |
| **Settings** | `Save Preferences` toggles | Local React state only | `GET / PATCH /api/users/me/preferences` + email mailer |
| **Settings / Login** | Password reset & `Remember Me` | `#admin-contact` link; `rememberMe` ignored | `POST /api/auth/change-password`, `/forgot-password`, `rememberMe` TTL |
| **Audit Trail** | Compliance log filtering | Only `limit` param; in-memory array | Server pagination, action/date/user filters, CSV export |
