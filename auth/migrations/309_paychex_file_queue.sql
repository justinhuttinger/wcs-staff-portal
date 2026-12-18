-- Paychex won't take documents for a worker still IN_PROGRESS (onboarding not
-- finished). Such files are queued here and a job uploads them once the
-- worker is active.
ALTER TABLE ticket_attachments
  ADD COLUMN IF NOT EXISTS paychex_queued_at timestamptz,
  ADD COLUMN IF NOT EXISTS paychex_last_error text;

CREATE INDEX IF NOT EXISTS idx_ticket_attachments_paychex_queue
  ON ticket_attachments(ticket_id) WHERE paychex_queued_at IS NOT NULL AND paychex_document_id IS NULL;
