-- Read-only audit: inventory storage buckets, public objects, and file/attachment URLs before migration.
-- Safe to run in Supabase SQL Editor. Does not modify data or expose file contents.
-- Tip: In the Supabase SQL Editor, select each numbered query block (1-5) and run it individually to view each result set.

-- 1. Storage buckets & object counts
SELECT
  b.id,
  b.name,
  b.public,
  b.file_size_limit,
  b.allowed_mime_types,
  count(o.id) AS object_count
FROM storage.buckets b
LEFT JOIN storage.objects o ON o.bucket_id = b.id
GROUP BY b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types
ORDER BY b.id;

-- 2. Legacy storage references in project_files & project_reports with project/client ownership status
SELECT
  'project_files' AS source_table,
  pf.id::text AS record_id,
  pf.project_id::text,
  p.client_id::text,
  pf.visibility AS publication_state,
  pf.file_path AS file_ref,
  CASE
    WHEN pf.file_path LIKE '/api/project-files/download?%' THEN 'already_private_route'
    WHEN p.id IS NULL OR nullif(trim(p.client_id), '') IS NULL THEN 'ambiguous_missing_client_id'
    WHEN pf.file_path LIKE '%/storage/v1/object/public/%' THEN 'legacy_public_storage'
    ELSE 'other_reference'
  END AS classification
FROM public.project_files pf
LEFT JOIN public.projects p ON p.id::text = pf.project_id::text
UNION ALL
SELECT
  'project_reports' AS source_table,
  pr.id::text AS record_id,
  pr.project_id::text,
  p.client_id::text,
  pr.visibility AS publication_state,
  pr.file_path AS file_ref,
  CASE
    WHEN pr.file_path LIKE '/api/project-files/download?%' THEN 'already_private_route'
    WHEN p.id IS NULL OR nullif(trim(p.client_id), '') IS NULL THEN 'ambiguous_missing_client_id'
    WHEN pr.file_path LIKE '%/storage/v1/object/public/%' THEN 'legacy_public_storage'
    ELSE 'other_reference'
  END AS classification
FROM public.project_reports pr
LEFT JOIN public.projects p ON p.id::text = pr.project_id::text
ORDER BY source_table, classification, record_id;

-- 3. Requirement submissions referencing file_paths arrays
SELECT
  s.id::text AS record_id,
  r.project_id::text,
  p.client_id::text,
  'Published to Client' AS publication_state,
  u.file_ref,
  CASE
    WHEN u.file_ref LIKE '/api/project-files/download?%' THEN 'already_private_route'
    WHEN p.id IS NULL OR nullif(trim(p.client_id), '') IS NULL THEN 'ambiguous_missing_client_id'
    WHEN u.file_ref LIKE '%/storage/v1/object/public/%' THEN 'legacy_public_storage'
    ELSE 'other_reference'
  END AS classification
FROM public.project_requirement_submissions s
JOIN public.project_requirements r ON r.id = s.requirement_id
LEFT JOIN public.projects p ON p.id::text = r.project_id::text
CROSS JOIN LATERAL unnest(coalesce(s.file_paths, '{}'::text[])) AS u(file_ref);

-- 4. Support tickets & replies referencing attachment URLs
SELECT
  'client_notifications' AS source_table,
  n.id::text AS record_id,
  n.project_id::text,
  n.client_id::text,
  coalesce(n.status, 'open') AS publication_state,
  att.value->>'url' AS file_ref
FROM public.client_notifications n
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(n.attachments) = 'array' THEN n.attachments ELSE '[]'::jsonb END
) AS att(value)
WHERE coalesce(att.value->>'url', '') <> ''
UNION ALL
SELECT
  'support_messages' AS source_table,
  m.id::text AS record_id,
  n.project_id::text,
  n.client_id::text,
  coalesce(n.status, 'open') AS publication_state,
  att.value->>'url' AS file_ref
FROM public.support_messages m
JOIN public.client_notifications n ON n.id = m.ticket_id
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(m.attachments) = 'array' THEN m.attachments ELSE '[]'::jsonb END
) AS att(value)
WHERE coalesce(att.value->>'url', '') <> '';

-- 5. Summary of public branding/avatar storage references (keep separate from private bucket retirement)
SELECT 'profiles' AS source_table, count(*) AS total_rows,
  count(*) FILTER (WHERE settings->>'avatar_url' LIKE '%/storage/v1/object/%') AS storage_refs
FROM public.profiles
UNION ALL
SELECT 'company_settings' AS source_table, count(*) AS total_rows,
  count(*) FILTER (
    WHERE company->>'logo' LIKE '%/storage/v1/object/%'
       OR company->>'stamp' LIKE '%/storage/v1/object/%'
       OR company->>'signature' LIKE '%/storage/v1/object/%'
       OR founder->>'signature' LIKE '%/storage/v1/object/%'
  ) AS storage_refs
FROM public.company_settings
UNION ALL
SELECT 'ai_knowledge_base' AS source_table, count(*) AS total_rows,
  count(*) FILTER (WHERE file_url LIKE '%/storage/v1/object/%') AS storage_refs
FROM public.ai_knowledge_base;
