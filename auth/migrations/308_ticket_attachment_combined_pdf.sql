-- A zip uploaded to a ticket gets a combined PDF of its documents, stored as
-- its own attachment. source_attachment_id points the PDF at its zip;
-- combine_note says what went in and what was left out.
ALTER TABLE ticket_attachments
  ADD COLUMN IF NOT EXISTS source_attachment_id uuid REFERENCES ticket_attachments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS combine_note text;

CREATE INDEX IF NOT EXISTS idx_ticket_attachments_source
  ON ticket_attachments(source_attachment_id) WHERE source_attachment_id IS NOT NULL;
