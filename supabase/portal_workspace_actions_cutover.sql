-- Follow-up for workspace actions. Run before deploying the new submission endpoint.
BEGIN;
CREATE OR REPLACE FUNCTION public.portal_submit_requirement(
 p_requirement_id uuid, p_client_id text, p_submitted_by text, p_text text,
 p_notes text, p_links text[], p_files text[]
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE requirement public.project_requirements%ROWTYPE;
BEGIN
 SELECT r.* INTO requirement FROM public.project_requirements r
 JOIN public.projects p ON p.id=r.project_id WHERE r.id=p_requirement_id AND p.client_id=p_client_id FOR UPDATE OF r;
 IF NOT FOUND OR coalesce(requirement.status, '') NOT IN ('pending','needs revision') THEN
  RAISE EXCEPTION 'Requirement unavailable for submission';
 END IF;
 INSERT INTO public.project_requirement_submissions(requirement_id,text_response,notes,links,file_paths,submitted_by)
 VALUES(p_requirement_id,p_text,p_notes,p_links,p_files,p_submitted_by);
 UPDATE public.project_requirements SET status='submitted' WHERE id=p_requirement_id;
END $$;
REVOKE ALL ON FUNCTION public.portal_submit_requirement(uuid,text,text,text,text,text[],text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_submit_requirement(uuid,text,text,text,text,text[],text[]) TO service_role;
DO $$
DECLARE tbl text; pol record;
BEGIN
 IF to_regprocedure('public.portal_staff_access(text,text)') IS NULL THEN RAISE EXCEPTION 'Identity cutover is required'; END IF;
 FOREACH tbl IN ARRAY ARRAY['project_requirements','project_requirement_submissions','project_approvals','project_files'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',tbl);
  FOR pol IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.' || tbl) AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE SELECT (%I), INSERT (%I), UPDATE (%I), REFERENCES (%I) ON public.%I FROM PUBLIC, anon, authenticated',pol.attname,pol.attname,pol.attname,pol.attname,tbl);
  END LOOP;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role',tbl);
  EXECUTE format('CREATE POLICY workspace_staff_read ON public.%I FOR SELECT TO authenticated USING (public.portal_staff_access(''projects'',''read'') OR public.portal_staff_access(''marketing'',''read''))',tbl);
  EXECUTE format('CREATE POLICY workspace_staff_create ON public.%I FOR INSERT TO authenticated WITH CHECK (public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''marketing'',''update''))',tbl);
  EXECUTE format('CREATE POLICY workspace_staff_update ON public.%I FOR UPDATE TO authenticated USING (public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''marketing'',''update'')) WITH CHECK (public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''marketing'',''update''))',tbl);
  EXECUTE format('CREATE POLICY workspace_staff_delete ON public.%I FOR DELETE TO authenticated USING (public.portal_staff_access(''projects'',''delete'') OR public.portal_staff_access(''marketing'',''delete''))',tbl);
 END LOOP;
END $$;
COMMIT;
