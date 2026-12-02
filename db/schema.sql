-- SEEPL Factory Acceptance Test (FAT) Certificate Generator
-- PostgreSQL Schema (Vercel Postgres / Neon / Supabase)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'ENGINEER', 'VIEWER')),
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('TESTED_SIGNATURE', 'WITNESSED_SIGNATURE', 'COMPANY_SEAL', 'LOGO')),
  label TEXT NOT NULL,
  person_name TEXT,
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  blob_url TEXT,
  data_base64 TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS company_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  company_name TEXT NOT NULL,
  manufacturer_name TEXT NOT NULL,
  doc_no TEXT NOT NULL,
  quality_assurance_plan TEXT NOT NULL,
  footer_line1 TEXT NOT NULL,
  footer_line2 TEXT NOT NULL,
  footer_email TEXT NOT NULL,
  default_tested_by TEXT NOT NULL DEFAULT '',
  default_witnessed_by TEXT NOT NULL DEFAULT '',
  default_tested_signature_id TEXT,
  default_witnessed_signature_id TEXT,
  default_company_seal_id TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'FINALIZED')),
  current_revision INTEGER NOT NULL DEFAULT 1,
  doc_no TEXT NOT NULL,
  rep_no TEXT NOT NULL,
  rep_date TEXT NOT NULL,
  work_order_no TEXT NOT NULL,
  panel_description TEXT NOT NULL,
  quantity TEXT NOT NULL,
  client TEXT NOT NULL,
  project TEXT NOT NULL,
  certificate_date TEXT NOT NULL,
  payload JSONB NOT NULL,
  tested_signature_id TEXT,
  witnessed_signature_id TEXT,
  company_seal_id TEXT,
  drive_file_id TEXT,
  drive_pdf_url TEXT,
  created_by TEXT,
  updated_by TEXT,
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_certificates_rep_no ON certificates (rep_no);
CREATE INDEX IF NOT EXISTS idx_certificates_wo_no ON certificates (work_order_no);
CREATE INDEX IF NOT EXISTS idx_certificates_client ON certificates (client);
CREATE INDEX IF NOT EXISTS idx_certificates_project ON certificates (project);
CREATE INDEX IF NOT EXISTS idx_certificates_date ON certificates (certificate_date);
CREATE INDEX IF NOT EXISTS idx_certificates_created_at ON certificates (created_at DESC);

CREATE TABLE IF NOT EXISTS certificate_revisions (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL REFERENCES certificates(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'FINALIZED')),
  rep_no TEXT NOT NULL,
  work_order_no TEXT NOT NULL,
  change_note TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL,
  drive_file_id TEXT,
  drive_pdf_url TEXT,
  revised_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (certificate_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_cert_revisions_cert_id ON certificate_revisions (certificate_id, revision_number DESC);
