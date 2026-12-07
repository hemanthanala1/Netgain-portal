-- Read-only structural verification. Run after portal_support_meetings_cutover.sql.
-- This does not replace testing real staff/client JWTs and application workflows.
DO $$
DECLARE tbl text; privilege_name text; policy_count integer;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['client_notifications','support_messages','meetings','communication_logs'] LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname=tbl AND c.relrowsecurity) THEN
   RAISE EXCEPTION 'RLS missing on %',tbl;
  END IF;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
   IF has_table_privilege('anon','public.' || tbl,privilege_name) THEN
    RAISE EXCEPTION 'Anonymous % privilege remains on %',privilege_name,tbl;
   END IF;
  END LOOP;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
   IF has_any_column_privilege('anon','public.' || tbl,privilege_name) THEN
    RAISE EXCEPTION 'Anonymous column % privilege remains on %',privilege_name,tbl;
   END IF;
  END LOOP;
  FOREACH privilege_name IN ARRAY ARRAY['TRUNCATE','REFERENCES','TRIGGER'] LOOP
   IF has_table_privilege('authenticated','public.' || tbl,privilege_name) THEN
    RAISE EXCEPTION 'Unexpected authenticated % privilege on %',privilege_name,tbl;
   END IF;
  END LOOP;
  SELECT count(*) INTO policy_count FROM pg_policies WHERE schemaname='public' AND tablename=tbl;
  IF policy_count<>4 OR EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=tbl AND (
      roles<>ARRAY['authenticated']::name[] OR
      policyname NOT IN ('portal_staff_read','portal_staff_create','portal_staff_update','portal_staff_delete') OR
      coalesce(qual,with_check,'') NOT LIKE '%portal_staff_access%'
    )
  ) THEN RAISE EXCEPTION 'Unexpected policies on %',tbl; END IF;
 END LOOP;
END $$;
SELECT tablename,policyname,cmd,roles,qual,with_check FROM pg_policies
WHERE schemaname='public' AND tablename IN ('client_notifications','support_messages','meetings','communication_logs')
ORDER BY tablename,cmd;
