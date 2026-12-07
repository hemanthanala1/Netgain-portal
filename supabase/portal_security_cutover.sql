-- STAGING FIRST. Review audit output and unresolved ownership before production.
BEGIN;
ALTER TABLE public.client_accounts ADD COLUMN IF NOT EXISTS auth_user_id uuid UNIQUE REFERENCES auth.users(id);
CREATE TABLE IF NOT EXISTS public.document_template_registry (
 id text PRIMARY KEY, templates jsonb NOT NULL CHECK (jsonb_typeof(templates) = 'array'), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.document_template_registry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_template_registry FROM anon, authenticated;
GRANT ALL ON public.document_template_registry TO service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit) VALUES ('project-files-private','project-files-private',false,20971520)
ON CONFLICT(id) DO UPDATE SET public=false, file_size_limit=20971520;
CREATE OR REPLACE FUNCTION public.portal_staff_access(module text, operation text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
 SELECT 1 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
 LEFT JOIN public.team_members t ON lower(t.email)=lower(u.email)
 LEFT JOIN public.custom_roles r ON r.name=coalesce(p.role,t.role)
 WHERE u.id=auth.uid() AND (p.id IS NOT NULL OR t.id IS NOT NULL) AND (t.id IS NULL OR t.status='active')
 AND (coalesce(p.role,t.role)='Founder' OR 'all'=ANY(coalesce(t.permissions,r.permissions,'{}'::text[]))
 OR module=ANY(coalesce(t.permissions,r.permissions,'{}'::text[]))
 OR module || ':' || operation=ANY(coalesce(t.permissions,r.permissions,'{}'::text[])))
 );
$$;
REVOKE ALL ON FUNCTION public.portal_staff_access(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portal_staff_access(text,text) TO authenticated;
DO $$
DECLARE tbl text; pol record; module text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['projects','quotations','sows','agreements','invoices','marketing_reports'] LOOP
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS client_id text REFERENCES public.crm_clients(id)',tbl);
  EXECUTE format($q$
   UPDATE public.%I d SET client_id=m.client_id FROM (
    SELECT d2.id,min(c.id) client_id FROM public.%I d2 JOIN public.crm_clients c ON
     nullif(lower(trim(to_jsonb(d2)->>'email')),'')=nullif(lower(trim(c.email)),'') OR
     nullif(lower(trim(to_jsonb(d2)->>'client')),'') IN (nullif(lower(trim(c.name)),''),nullif(lower(trim(c.business)),''))
    GROUP BY d2.id HAVING count(DISTINCT c.id)=1
   ) m WHERE d.id=m.id AND d.client_id IS NULL
  $q$,tbl,tbl);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  EXECUTE format('REVOKE ALL ON public.%I FROM anon',tbl);
  module := CASE WHEN tbl='projects' THEN 'projects' WHEN tbl='marketing_reports' THEN 'marketing' ELSE 'documents' END;
  EXECUTE format('CREATE POLICY staff_read ON public.%I FOR SELECT TO authenticated USING (public.portal_staff_access(%L,''read''))',tbl,module);
  EXECUTE format('CREATE POLICY staff_create ON public.%I FOR INSERT TO authenticated WITH CHECK (public.portal_staff_access(%L,''create''))',tbl,module);
  EXECUTE format('CREATE POLICY staff_update ON public.%I FOR UPDATE TO authenticated USING (public.portal_staff_access(%L,''update'')) WITH CHECK (public.portal_staff_access(%L,''update''))',tbl,module,module);
  EXECUTE format('CREATE POLICY staff_delete ON public.%I FOR DELETE TO authenticated USING (public.portal_staff_access(%L,''delete''))',tbl,module);
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['client_accounts','document_tokens'] LOOP
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon',tbl);
  module := CASE WHEN tbl='client_accounts' THEN 'crm' ELSE 'documents' END;
  EXECUTE format('CREATE POLICY staff_manage ON public.%I FOR ALL TO authenticated USING (public.portal_staff_access(%L,''update'')) WITH CHECK (public.portal_staff_access(%L,''update''))',tbl,module,module);
 END LOOP;
END $$;
-- Protect the role and ownership records used by server authorization.
DO $$
DECLARE tbl text; pol record; module text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['profiles','team_members','custom_roles','crm_clients'] LOOP
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon',tbl);
  module := CASE WHEN tbl='crm_clients' THEN 'crm' ELSE 'team' END;
  EXECUTE format('CREATE POLICY staff_read ON public.%I FOR SELECT TO authenticated USING (public.portal_staff_access(%L,''read''))',tbl,module);
  EXECUTE format('CREATE POLICY staff_manage ON public.%I FOR ALL TO authenticated USING (public.portal_staff_access(%L,''update'')) WITH CHECK (public.portal_staff_access(%L,''update''))',tbl,module,module);
 END LOOP;
END $$;
CREATE POLICY own_profile_read ON public.profiles FOR SELECT TO authenticated USING (id=auth.uid());
CREATE POLICY role_names_read ON public.custom_roles FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY own_team_read ON public.team_members FOR SELECT TO authenticated USING (lower(email)=lower(auth.jwt()->>'email'));
COMMIT;
