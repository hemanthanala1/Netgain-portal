-- Read only: compare staging and production before cutover.
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname IN ('public','storage') ORDER BY schemaname,tablename,policyname;
SELECT table_name,grantee,privilege_type FROM information_schema.role_table_grants
WHERE table_schema='public' AND grantee IN ('anon','authenticated') ORDER BY table_name,grantee;
SELECT id,name,public,file_size_limit,allowed_mime_types FROM storage.buckets;
SELECT id,email,client_id,status FROM public.client_accounts ORDER BY email;
