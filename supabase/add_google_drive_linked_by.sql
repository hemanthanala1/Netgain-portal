-- Required by the Google Drive workspace link API to resolve the account owner.
ALTER TABLE public.project_drive_mapping ADD COLUMN IF NOT EXISTS linked_by TEXT;
