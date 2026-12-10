# CODING.md — Uptoware Fleet ERP Engineering & Agent Guide

This document defines the architecture, domain rules, security boundaries, UI/UX standards, and deployment protocol for **Uptoware Fleet ERP**. All coding agents working on this repository must follow these rules.

---

## 1. Architecture & Stack

- **Frontend / BFF:** Next.js App Router (`frontend/src/app/**`), TypeScript, Tailwind CSS.
- **Backend:** Frappe / ERPNext (`FRAPPE_URL`), accessed **only** through server-side Next.js API routes (`frontend/src/app/api/**`) and `frontend/src/lib/frappe.ts`.
- **Never** call Frappe directly from client components (`'use client'`). Always go through `/api/...` routes.
- **Never** hardcode sample/mock arrays or fake metrics in production code. All data must come from Frappe/ERPNext.

---

## 2. Security, Auth & Strict Mine-Site Isolation

### Authentication & RBAC
- Every `/api/**` route (except `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`) **must**:
  1. Call `const auth = await getAuthenticatedUser(request);` and return `401` if `!auth`.
  2. Call `checkPermission(auth.user, '<module>', 'view' | 'manage' | 'full')` and return `403` if unauthorized.
- Never rely solely on `middleware.ts` cookie presence; always validate the session via `getAuthenticatedUser(request)`.
- Never add demo-session bypasses or hardcoded `adminToken` fallbacks in production code paths.

### Absolute Mine-Site Isolation (`mineAuth.ts`)
- Every mine-scoped `GET` list, `/options` endpoint, `[id]` detail/mutation route, and `POST`/`PUT`/`DELETE` handler **must** use `frontend/src/lib/mineAuth.ts`:
  - `validateAndResolveMineFilter(auth.user, requestedMine)` for list and `/options` queries.
  - `validateWriteMineSite(auth.user, targetMineSite)` for `POST` / `PUT` payloads.
  - `validateDocumentMineOwnership(auth.user, docMineSite)` for `[id]` `GET` / `PUT` / `DELETE` / `transition` routes.
- **Zero-Leak Rule:** Never use `!v.customMineSite` or `!d.customMineSite` in scoped filters, and never fall back to returning all mines' records when a mine has 0 matches.
- **Frontend `useMine()` Rule:** Every operational page and data-entry modal must use `useMine()` (`currentMine`, `allowedMines`, `isAllMines`, `isSingleMine`) and pass `mine_site=${encodeURIComponent(currentMine)}` to API requests when `currentMine !== 'ALL' && currentMine !== 'UNASSIGNED'`.

---

## 3. Core Domain Rules

### Trip Logging & Reconciliation
- **Reconcile Hub Cards:** Never show premature `Avg` or `Total` on unreconciled/pending trips. Display strictly: Date (`DD.MM.YYYY`), Shift, Vehicle Number, Lead/Route, Trip Count, and `[Reconcile & Enter Avg ->]`.
- **Reconcile Form:** Assigned Driver and Challan fields are removed from reconcile view. `Rate per Ton` is strictly read-only from Lead Master. `Quantity` (`Trips × Avg`) and `Amount` (`Qty × Rate`) compute dynamically.
- **Workflow Integrity:** Never edit `trip_status` directly via `PUT`; always use `frappe.model.workflow.apply_workflow` (`Draft` → `Dispatched` → `Weighbridge Confirmed` → `Approved`).
- **Driver Dropdown:** Include all active employees with driving designations (`Driver`, `Operator`, `P/L Opt`), auto-activating any suspended driver profiles with active employment.

### Attendance & Salary
- **Driver & Operator Matrix Footer:** Display centered shift-wise totals (`Shift A: X | Shift B: Y | Shift C: Z`) for present drivers, mirroring Other Staff.
- **Attendance Summary (1–31 Matrix):** Full borders, clear typography, without `Absent` or `Total Salary` columns.
- **Attendance Home:** Current month present staff only (`Sl No, Emp Name, Designation, Total Present, Rate Per Day, Total Amount, Bank Details`).
- **Vehicle Wise Attendance:** Groups monthly `Present` / `Half Day` driver attendance by `Vehicle No` with `1..30/31` day columns, per-vehicle `TOTAL`, overall `TOTAL`, Print, and Download CSV.

### Vehicle Income & Fuel Audit
- Fuel dispensation entries in `HsdAverageMenu` must persist directly to Frappe's `Fuel Log` DocType so they reflect dynamically under `HSD Diesel Consumption Log` in Vehicle Income.

---

## 4. Code Quality & UI/UX Discipline

- **Scope:** Only modify files relevant to the requested task. Never rewrite unrelated pages or backend logic.
- **No Truncation / Placeholders:** Always write complete, production-ready code. Never use `// rest of code remains the same`.
- **No Inline CSS:** Never add `<style>` tags or `style="..."` attributes in React components (use Tailwind utility classes).
- **Color & Layout:** Stick to the app's 3-tier palette (Primary `blue-900`, Secondary `slate` accents, Neutrals `slate-50/100/200/900`), generous padding, left-aligned text columns, and right-aligned numeric/currency/date columns.
- **AppShell & Sidebar:** Keep `AppShell` and `Sidebar` locked to `h-screen overflow-hidden` so only inner containers scroll.

---

## 5. Verification & Production Deployment Protocol

Never report a task as complete until **all** of the following pass:

1. **Local Build Check:**
   ```bash
   cd frontend && npm run build
   ```
2. **Commit & Push to `origin/main`:**
   ```bash
   git add <files> && git commit -m "<type>: <concise summary>" && git push origin main
   ```
3. **Deploy to EC2 Production (`https://fleet.uptoware.com`):**
   ```bash
   ssh -i C:\Users\Admin\Downloads\fleet-key.pem -o StrictHostKeyChecking=no ubuntu@13.239.121.225 "cd /home/ubuntu/uptoware-fleet-erp && git pull origin main && cd frontend && npm run build && sudo systemctl restart uptoware-frontend.service && sudo systemctl is-active uptoware-frontend.service"
   ```
   Confirm `uptoware-frontend.service` reports `active`.
