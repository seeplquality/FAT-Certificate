# SEEPL – Factory Acceptance Test (FAT) Certificate Generator

Production web application for **Saravanan Electricals & Engineering Pvt. Ltd. (SEEPL)** to prepare, manage, revise, and export official 3-page Factory Acceptance Test (FAT) Certificates as structured A4 PDFs.

---

## Key Capabilities

1. **Exact 3-Page SEEPL FAT Certificate PDF (`pdfkit` + bundled Unicode DejaVu Sans TTF)**
   - **Page 1**: SEEPL logo header, `DOC NO: SEEPL/FAT/QC/01/26-27`, auto-synced `REP.DATE`, auto-generated `REP.NO` (`YYYYMM + normalized WO`), General Information table, two-column Technical Details table, and 5-point Test Detail table.
   - **Page 2**: `1. GENERAL AND FUNCTIONAL CHECKS` (GA dimensions with 3 sub-rows, paint thickness, BOM verification, calibration, door/breaker/metering/interlocks/power & control circuit/earthing/functional test, and `MAIN BUSBAR DETAILS`).
   - **Page 3**: `2. ROUTINE TESTS;` side-by-side Before/After High Voltage readings (`R-Y` through `E-N` with `>200 MΩ`), `3. High Voltage Break Down Test`, `TEST REMARKS`, uploaded PNG/JPG signatures (`Tested By` and `Witnessed by`), synced `Date`, and center-bottom transparent official SEEPL company seal.
   - Consistent header, outer page frame, and SEEPL footer (`SARAVANAN ELECTRICALS ENGINEERING PVT LTD., (ESA GRADE GOVERNMENT LICENCED CONTRACTORS ESA 490) ... info@seepl.in`) on every page.

2. **Google Sheets API Integration**
   - Connects dynamically to Spreadsheet ID `1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU` (worksheet GID `2090056602`).
   - Dynamically locates the worksheet by GID and maps actual column headers (`DATE`, `WO:NO`, `PROJECT`, `PANEL NAME`, `QUANTITY`, and `CLIENT` if present).
   - Handles grouped multi-panel Work Orders (e.g., `SEEPL/137/26-27`), forward-fills inherited Work Order & Project rows, detects duplicate/incomplete rows with UI warnings, and provides a live **Refresh Sheet** action.

3. **Persistence, Revisions & RBAC Security**
   - **Google Sheets Backend (Zero-SQL Option)**: When `DATABASE_URL` is omitted and Google Service Account credentials are set, the app automatically creates and uses `FAT_Users`, `FAT_Settings`, `FAT_Assets`, `FAT_Asset_Chunks`, `FAT_Certificates`, and `FAT_Revisions` tabs in your Google Spreadsheet (`GOOGLE_DB_SPREADSHEET_ID`, or `GOOGLE_SPREADSHEET_ID` by default).
   - **PostgreSQL Option**: Optionally set `DATABASE_URL` (Neon, Supabase, Vercel Postgres, or AWS RDS) to use PostgreSQL instead.
   - Optional **Vercel Blob** (`BLOB_READ_WRITE_TOKEN`) for binary signature/seal storage (automatically falls back to chunked Google Sheets or PostgreSQL storage when omitted).
   - **Revision History**: Finalized certificates are never silently overwritten; subsequent edits create numbered revisions (`Rev 2`, `Rev 3`, ...) with PDF download per revision.
   - **Role-Based Access Control**: `ADMIN`, `ENGINEER`, and `VIEWER` roles backed by scrypt password hashing and HMAC-SHA256 HTTP-only session cookies.

---

## Local Development Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. In local development (when `DATABASE_URL` is omitted and `VERCEL` is not `1`), records persist locally in `.data/seepl-db.json` and a default admin (`admin@seepl.in` / `SeeplAdmin@2026`, or your `.env.local` values) is seeded automatically.

---

## Google Sheets Service Account Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable the **Google Sheets API**.
3. Create a **Service Account** (`IAM & Admin -> Service Accounts`) and generate a **JSON Key**.
4. Open the SEEPL Google Spreadsheet (`https://docs.google.com/spreadsheets/d/1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU/edit?gid=2090056602`) and click **Share**.
5. Share the spreadsheet with **Editor** permission (or **Viewer** on the Work Orders sheet + **Editor** on a separate `GOOGLE_DB_SPREADSHEET_ID` sheet) to the Service Account's `client_email` (e.g., `seepl-fat-reader@your-project.iam.gserviceaccount.com`).
6. Set `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_PRIVATE_KEY` in Vercel Environment Variables (never in frontend code).

---

## Deploying to Vercel (Frontend on Vercel + Backend on Google Sheets)

1. Push this repository to GitHub/GitLab/Bitbucket and import it into **Vercel**.
2. Configure the following **Environment Variables** in Vercel Project Settings:
   - `AUTH_SECRET` — random 32+ character secret (`openssl rand -hex 32`)
   - `ADMIN_EMAIL` — initial administrator email (e.g., `admin@seepl.in`)
   - `ADMIN_NAME` — initial administrator display name
   - `ADMIN_PASSWORD` — initial administrator password (min 8 chars)
   - `GOOGLE_SPREADSHEET_ID` — `1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU`
   - `GOOGLE_SHEET_GID` — `2090056602`
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` — your Service Account email
   - `GOOGLE_PRIVATE_KEY` — your Service Account PEM private key
   - `GOOGLE_DB_SPREADSHEET_ID` *(optional)* — separate Google Spreadsheet ID for FAT database tabs (defaults to `GOOGLE_SPREADSHEET_ID`)
   - `GOOGLE_DRIVE_FOLDER_ID` *(recommended)* — Google Drive Folder ID where finalized FAT PDFs are automatically saved and linked
   - `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` *(optional)* — required only if uploading to a personal `My Drive` folder instead of a Google Workspace Shared Drive
   - `DATABASE_URL` *(optional)* — set only if you want PostgreSQL instead of Google Sheets backend
   - `BLOB_READ_WRITE_TOKEN` *(optional)* — Vercel Blob token for uploaded PNG/JPG signatures & seal
   - `ALLOW_OFFLINE_SHEET_SNAPSHOT` — set to `false` in production once Service Account is verified
3. Deploy! The Google Sheets backend tabs (`FAT_Users`, `FAT_Settings`, `FAT_Assets`, `FAT_Asset_Chunks`, `FAT_Certificates`, `FAT_Revisions`) and initial admin account are created automatically on first request.

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
