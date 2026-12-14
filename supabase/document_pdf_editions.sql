-- Deploy before enabling the document-edition publisher. No backfill is attempted:
-- earlier PDFs that were never stored are not represented as historical editions.
-- The service role is the only caller. No object policies are granted to anon/authenticated.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('netgain-pdf-editions', 'netgain-pdf-editions', false, 4194304, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- Protect these PDFs even if an older permissive storage policy uses a broad predicate.
-- The server's service role bypasses RLS; no client/session role can read or write the bucket.
drop policy if exists netgain_pdf_editions_server_only on storage.objects;
create policy netgain_pdf_editions_server_only on storage.objects
  as restrictive for all to public
  using (bucket_id <> 'netgain-pdf-editions')
  with check (bucket_id <> 'netgain-pdf-editions');
