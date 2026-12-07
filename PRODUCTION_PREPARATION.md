# Uptoware Fleet ERP — Production Preparation Checklist

Reference guide for transitioning from UAT/Demo to live client production on `https://fleet.uptoware.com` (EC2 `13.239.121.225`).

---

## 1. What to REMOVE / DISABLE Before Go-Live

1. **1-Click Demo Login & Demo Bypass Paths**
   - `frontend/src/app/login/page.tsx`: Remove `DEMO_USERS` and the **Quick Demo Access** panel so users authenticate strictly with email + password.
   - `frontend/src/lib/auth.ts`: Remove `DEMO_ACCOUNTS` and `demo-session-*` / `local-demo-session` fast-paths in `getAuthenticatedUser`, and ensure `LOCAL_DEMO_MODE` is unset/disabled in `.env.local`.

2. **Hardcoded Default Demo Password (`password`)**
   - `frontend/src/lib/frappe.ts` (`createAdminUser`): Remove `DEMO_DEFAULT_PASSWORD = 'password'` and accept a strong password or send a welcome reset email.
   - `frontend/src/app/admin/page.tsx`: Replace the locked/disabled `value="password"` field in the Create User modal with a real password input.
   - **Frappe `System Settings`**: Re-enable `enable_password_policy = 1` and `minimum_password_score = 2` on the production Frappe backend.

3. **Hardcoded `user1` / `user2` / `user3` Email Overrides**
   - `frontend/src/lib/auth.ts`: Remove `userIdentifier.includes('user1' | 'user2' | 'user3')` overrides once all production users are created with explicit Frappe roles (`Maintenance Stores User`, `Site Supervisor User`, `Reconcile Incharge User`).

4. **Demo Users & Trial Records**
   - Disable or remove demo users (`demo.admin@uptoware.com`, `user1@uptoware.com`, `user2@uptoware.com`, `user3@uptoware.com`, `fleet.manager@uptoware.com`, `dispatcher@uptoware.com`, `workshop.supervisor@uptoware.com`, `accountant@uptoware.com`).
   - Clear trial transactions (`Mining Trip`, `Fuel Log`, `Purchase Order`, `Stock Entry`, `Vehicle Breakdown`, `Sales Invoice`) before client handover.

5. **Vendor Admin Visibility (Optional Review)**
   - `frontend/src/lib/frappe.ts` (`getAdminUsers`): Decide whether to keep filtering `sahooashutosh` out of `/admin` User & Role Roster or show all System Managers.

---

## 2. What to ADD / CONFIGURE Before Go-Live

1. **Full User Management in `/admin`**
   - Update `POST /api/admin/users` to accept admin-entered strong passwords (or trigger Frappe `send_welcome_email: 1`).
   - Add **Reset Password**, **Edit Role / Mine Site**, and **Enable / Disable User** controls on user rows in `frontend/src/app/admin/page.tsx`.

2. **Reset Serial Numbering Counters After Trial Cleanup**
   - In Frappe **Naming Series**, reset counters back to `0` after deleting trial records so production documents start cleanly at `/1`:
     - Purchase Order: `JBRE/PO/26-27/.#`
     - Service Order: `JBRE/SVO/26-27/.#`
     - Sales Order / Invoice: `JBRE/SO/26-27/.#`
     - HSD Log (`Fuel Log`): `JBRE/HSD/26-27/.#`

3. **Automated Database & File Backups**
   - Configure a daily cron job on EC2 (`13.239.121.225`) running `bench backup --with-files` and syncing backups off-server (e.g., AWS S3) to protect MariaDB and `/private/files` (uploaded bills, photos, compliance documents).

4. **Site & Warehouse Isolation Audit**
   - Verify every production user has the exact `User Permission` (`allow: 'Mine Site'`) assigned in Frappe.
   - Verify site-specific warehouses have `custom_mine_site` set, while central `Stores - U` remains unassigned.

5. **Production Environment & Service Health**
   - Confirm `/home/ubuntu/uptoware-fleet-erp/frontend/.env.local` has `NEXT_PUBLIC_APP_URL=https://fleet.uptoware.com`, `FRAPPE_URL=http://127.0.0.1:8080`, `NODE_ENV=production`.
   - Ensure `uptoware-frontend.service` and Frappe services are enabled on boot (`systemctl is-enabled`) with log rotation configured.
