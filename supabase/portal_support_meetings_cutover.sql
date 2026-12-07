-- Run after portal_security_cutover.sql and deployment of the client server endpoints.
-- Transactional and rerunnable; preserves all records. Missing prerequisites abort safely.
BEGIN;
DO $$
DECLARE tbl text; pol record; permission_module text; operation text; predicate text;
BEGIN
 IF to_regprocedure('public.portal_staff_access(text,text)') IS NULL THEN
  RAISE EXCEPTION 'Run portal_security_cutover.sql first';
 END IF;
 FOREACH tbl IN ARRAY ARRAY['client_notifications','support_messages','meetings','communication_logs'] LOOP
  IF to_regclass('public.' || tbl) IS NULL THEN
   RAISE EXCEPTION 'Required table public.% is missing', tbl;
  END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
  -- Remove permissive legacy policies: adding restrictive-looking policies alone is insufficient.
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',pol.policyname,tbl);
  END LOOP;
  -- PUBLIC grants are inherited by anon/authenticated; revoke both table and column grants.
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated',tbl);
  FOR pol IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.' || tbl) AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE SELECT (%I), INSERT (%I), UPDATE (%I), REFERENCES (%I) ON public.%I FROM PUBLIC, anon, authenticated',pol.attname,pol.attname,pol.attname,pol.attname,tbl);
  END LOOP;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role',tbl);
  permission_module := CASE WHEN tbl IN ('client_notifications','support_messages') THEN 'support' WHEN tbl='meetings' THEN 'meetings' ELSE 'communications' END;
  FOREACH operation IN ARRAY ARRAY['read','create','update','delete'] LOOP
   predicate := format('public.portal_staff_access(%L,%L)',permission_module,operation);
   -- Replying to an existing request is a support update, not creating a new request.
   IF tbl='support_messages' AND operation='create' THEN
    predicate := '(public.portal_staff_access(''support'',''update'') AND sender_role = ''team'' AND EXISTS (SELECT 1 FROM public.client_notifications n WHERE n.id=ticket_id AND n.type=''support''))';
   END IF;
   IF tbl='communication_logs' AND operation='read' THEN
    predicate := '(' || predicate || ' OR public.portal_staff_access(''meetings'',''read''))';
   END IF;
   -- Existing CRM detail panels display related tickets and meeting summaries.
   IF tbl IN ('client_notifications','meetings') AND operation='read' THEN
    predicate := '(' || predicate || ' OR public.portal_staff_access(''crm'',''read''))';
   END IF;
   -- Project/marketing screens may create non-support notifications only.
   IF tbl='client_notifications' AND operation='create' THEN
    predicate := '(' || predicate || ' OR (type=''project'' AND (public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''marketing'',''update''))) OR (type=''marketing'' AND public.portal_staff_access(''marketing'',''update'')))';
   END IF;
   IF operation='read' THEN
    EXECUTE format('CREATE POLICY portal_staff_read ON public.%I FOR SELECT TO authenticated USING (%s)',tbl,predicate);
   ELSIF operation='create' THEN
    EXECUTE format('CREATE POLICY portal_staff_create ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',tbl,predicate);
   ELSIF operation='update' THEN
    EXECUTE format('CREATE POLICY portal_staff_update ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',tbl,predicate,predicate);
   ELSE
    EXECUTE format('CREATE POLICY portal_staff_delete ON public.%I FOR DELETE TO authenticated USING (%s)',tbl,predicate);
   END IF;
  END LOOP;
 END LOOP;
END $$;
COMMIT;
