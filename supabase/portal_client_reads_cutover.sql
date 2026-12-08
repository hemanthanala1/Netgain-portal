-- Deploy scoped client reads before applying. Preserves records; fails atomically if prerequisites are missing.
BEGIN;
DO $$
DECLARE tbl text; pol record; read_rule text; create_rule text; write_rule text; delete_rule text;
BEGIN
 IF to_regprocedure('public.portal_staff_access(text,text)') IS NULL THEN RAISE EXCEPTION 'Identity cutover is required'; END IF;
 FOREACH tbl IN ARRAY ARRAY['project_links','project_reports','project_activity_timeline','project_milestones','project_tasks','project_announcements','project_risks','project_dependencies','project_notes','project_work_logs','project_notifications','document_timeline','document_signatures','document_approvals','document_versions'] LOOP
  IF to_regclass('public.' || tbl) IS NULL THEN RAISE EXCEPTION 'Missing required table: %',tbl; END IF;
  IF tbl LIKE 'document_%' THEN
   read_rule := 'public.portal_staff_access(''documents'',''read'')';
   create_rule := 'public.portal_staff_access(''documents'',''create'') OR public.portal_staff_access(''documents'',''update'')';
   write_rule := 'public.portal_staff_access(''documents'',''update'')';
   delete_rule := 'public.portal_staff_access(''documents'',''delete'')';
  ELSE
   read_rule := 'public.portal_staff_access(''projects'',''read'') OR public.portal_staff_access(''marketing'',''read'')';
   write_rule := 'public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''marketing'',''update'')';
   delete_rule := 'public.portal_staff_access(''projects'',''delete'') OR public.portal_staff_access(''marketing'',''delete'')';
   create_rule := write_rule || ' OR public.portal_staff_access(''projects'',''create'') OR public.portal_staff_access(''marketing'',''create'')';
  END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',tbl);
  FOR pol IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.' || tbl) AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE SELECT (%I), INSERT (%I), UPDATE (%I), REFERENCES (%I) ON public.%I FROM PUBLIC, anon, authenticated',pol.attname,pol.attname,pol.attname,pol.attname,tbl);
  END LOOP;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role',tbl);
  EXECUTE format('CREATE POLICY client_boundary_staff_read ON public.%I FOR SELECT TO authenticated USING (%s)',tbl,read_rule);
  EXECUTE format('CREATE POLICY client_boundary_staff_create ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',tbl,create_rule);
  EXECUTE format('CREATE POLICY client_boundary_staff_update ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',tbl,write_rule,write_rule);
  EXECUTE format('CREATE POLICY client_boundary_staff_delete ON public.%I FOR DELETE TO authenticated USING (%s)',tbl,delete_rule);

 END LOOP;
END $$;
COMMIT;
