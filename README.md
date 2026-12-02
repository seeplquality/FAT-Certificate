# SEEPL – Factory Acceptance Test (FAT) Certificate Generator

Production web application for **Saravanan Electricals & Engineering Pvt. Ltd. (SEEPL)** to prepare, manage, revise, and export official 3-page Factory Acceptance Test (FAT) Certificates as structured A4 PDFs.

**Architecture:** **Vercel** (Next.js frontend & PDF generator) + **Google Apps Script** (Work Orders spreadsheet + persistent Google Sheets database tabs + Google Drive PDF archival). No external SQL database, Service Account JSON keys, or OAuth credentials required.

---

## Key Capabilities

1. **Exact 3-Page SEEPL FAT Certificate PDF (`pdfkit` + bundled Unicode DejaVu Sans TTF)**
   - **Page 1**: SEEPL logo header, `DOC NO: SEEPL/FAT/QC/01/26-27`, auto-synced `REP.DATE`, auto-generated `REP.NO` (`YYYYMM + normalized WO`), General Information table, two-column Technical Details table, and 5-point Test Detail table.
   - **Page 2**: `1. GENERAL AND FUNCTIONAL CHECKS` (GA dimensions with 3 sub-rows, paint thickness, BOM verification, calibration, door/breaker/metering/interlocks/power & control circuit/earthing/functional test, and `MAIN BUSBAR DETAILS`).
   - **Page 3**: `2. ROUTINE TESTS;` side-by-side Before/After High Voltage readings (`R-Y` through `E-N` with `>200 MΩ`), `3. High Voltage Break Down Test`, `TEST REMARKS`, uploaded PNG/JPG signatures (`Tested By` and `Witnessed by`), synced `Date`, and center-bottom transparent official SEEPL company seal.

2. **Google Apps Script Backend (`apps-script/Code.gs`)**
   - Reads Work Orders live from Spreadsheet `1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU` (`gid=2090056602`).
   - Automatically creates and manages database tabs (`FAT_Users`, `FAT_Settings`, `FAT_Assets`, `FAT_Asset_Chunks`, `FAT_Certificates`, `FAT_Revisions`) in Google Sheets.
   - Uploads finalized 3-page FAT Certificate PDFs directly into Google Drive (`SEEPL FAT Certificates` folder, or a custom `DRIVE_FOLDER_ID`), storing the Drive link on every certificate and revision.

3. **Revision Safety & Role-Based Access Control**
   - Finalized certificates are never silently overwritten; subsequent edits create numbered revisions (`Rev 2`, `Rev 3`, ...).
   - `ADMIN`, `ENGINEER`, and `VIEWER` roles backed by scrypt password hashing and HMAC-SHA256 HTTP-only session cookies.

---

## Step 1: Deploy Google Apps Script (`apps-script/Code.gs`)

1. Open your SEEPL Work Order Google Spreadsheet:
   `https://docs.google.com/spreadsheets/d/1Q2fAZjxLwgy2koaY-yhL631IlB_HOmTWvK8hMD8qAKU/edit?gid=2090056602`
2. Click **Extensions → Apps Script**.
3. Copy the entire contents of `apps-script/Code.gs` and paste it into `Code.gs`, then click **Save**.
4. Open **Project Settings (gear icon) → Script Properties → Add script property**:
   - `APPS_SCRIPT_SECRET`: enter a strong random secret string (you will paste the exact same value into Vercel).
   - `DRIVE_FOLDER_ID` *(optional)*: paste a Google Drive Folder ID if you want PDFs saved in a specific folder; if omitted, the script automatically creates and uses a folder named **SEEPL FAT Certificates** in your Google Drive.
5. Click **Deploy → New deployment → Select type: Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
6. Click **Deploy**, authorize Google Sheets & Google Drive access when prompted, and copy the **Web app URL** (ending in `/exec`).

---

## Step 2: Deploy to Vercel

1. Import `seeplquality/FAT-Certificate` into [Vercel](https://vercel.com/new).
2. Add these **Environment Variables** in Vercel:
   - `AUTH_SECRET` — random 32+ character string (`openssl rand -hex 32`)
   - `ADMIN_EMAIL` — initial admin email (e.g., `admin@seepl.in`)
   - `ADMIN_NAME` — initial admin display name
   - `ADMIN_PASSWORD` — initial admin password (min 8 chars)
   - `APPS_SCRIPT_URL` — the `/exec` Web App URL copied from Step 1
   - `APPS_SCRIPT_SECRET` — exact same secret you set in Apps Script Script Properties
   - `ALLOW_OFFLINE_SHEET_SNAPSHOT` — set to `false` once live sync is verified
3. Click **Deploy**!

---

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

When `APPS_SCRIPT_URL` is omitted locally, the app persists to `.data/seepl-db.json` with a default local admin (`admin@seepl.in` / `SeeplAdmin@2026`) and the synced Work Order snapshot.

---

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
