-- Track files saved to a worker's Paychex file, so the same file is never
-- uploaded twice: new-hire ticket attachments and compensation packages.
ALTER TABLE ticket_attachments
  ADD COLUMN IF NOT EXISTS paychex_document_id text,
  ADD COLUMN IF NOT EXISTS paychex_uploaded_at timestamptz;

ALTER TABLE compensation_packages
  ADD COLUMN IF NOT EXISTS paychex_document_id text,
  ADD COLUMN IF NOT EXISTS paychex_uploaded_at timestamptz;
