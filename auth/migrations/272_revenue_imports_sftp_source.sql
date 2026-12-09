-- Allow 'sftp' as an abc_revenue_imports.source, for the daily ABC Arcus SFTP
-- pull (auth/src/services/revenueSftp.js). Migration 019 declared the CHECK
-- inline, so its name is Postgres's default; drop whichever CHECK constraint
-- covers source rather than trusting that name.
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
    WHERE con.conrelid = 'public.abc_revenue_imports'::regclass
      AND con.contype = 'c'
      AND att.attname = 'source'
  LOOP
    EXECUTE format('ALTER TABLE public.abc_revenue_imports DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE public.abc_revenue_imports
  ADD CONSTRAINT abc_revenue_imports_source_check
  CHECK (source IN ('sendgrid_webhook', 'admin_upload', 'sftp'));
