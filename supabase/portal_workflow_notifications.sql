-- Deploy with workflow notification code. Atomic in-app events + retryable per-device push.
BEGIN;
CREATE TABLE IF NOT EXISTS public.portal_push_subscriptions (
 id text PRIMARY KEY, user_type text NOT NULL CHECK(user_type IN ('admin','client')), user_id text NOT NULL,
 client_id text, client_company text, subscription jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.portal_notification_events (
 event_key text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.portal_push_queue (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_key text NOT NULL REFERENCES public.portal_notification_events(event_key),
 subscription_id text NOT NULL REFERENCES public.portal_push_subscriptions(id) ON DELETE CASCADE,
 payload jsonb NOT NULL, attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
 lease_id uuid, sent_at timestamptz, last_error text, UNIQUE(event_key,subscription_id)
);
CREATE INDEX IF NOT EXISTS portal_push_queue_ready ON public.portal_push_queue(available_at) WHERE sent_at IS NULL;
DO $$ DECLARE t text; p record; BEGIN
 FOREACH t IN ARRAY ARRAY['portal_push_subscriptions','portal_notification_events','portal_push_queue','push_subscriptions'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t);
  END LOOP;
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
 END LOOP;
END $$;
DO $$ DECLARE p record; BEGIN
 ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
 FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='notifications' LOOP
  EXECUTE format('DROP POLICY %I ON public.notifications',p.policyname);
 END LOOP;
 REVOKE ALL ON public.notifications FROM PUBLIC,anon,authenticated;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.notifications TO authenticated;
 GRANT ALL ON public.notifications TO service_role;
 EXECUTE 'CREATE POLICY workflow_staff_read ON public.notifications FOR SELECT TO authenticated USING (public.portal_staff_access(''communications'',''read'') OR public.portal_staff_access(''support'',''read'') OR public.portal_staff_access(''documents'',''read'') OR public.portal_staff_access(''projects'',''read'') OR public.portal_staff_access(''finance'',''read''))';
 EXECUTE 'CREATE POLICY workflow_staff_update ON public.notifications FOR UPDATE TO authenticated USING (public.portal_staff_access(''communications'',''read'') OR public.portal_staff_access(''support'',''read'') OR public.portal_staff_access(''documents'',''read'') OR public.portal_staff_access(''projects'',''read'') OR public.portal_staff_access(''finance'',''read'')) WITH CHECK (public.portal_staff_access(''communications'',''read'') OR public.portal_staff_access(''support'',''read'') OR public.portal_staff_access(''documents'',''read'') OR public.portal_staff_access(''projects'',''read'') OR public.portal_staff_access(''finance'',''read''))';
 EXECUTE 'CREATE POLICY workflow_staff_create ON public.notifications FOR INSERT TO authenticated WITH CHECK (public.portal_staff_access(''communications'',''update'') OR public.portal_staff_access(''support'',''update'') OR public.portal_staff_access(''documents'',''update'') OR public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''finance'',''update''))';
 EXECUTE 'CREATE POLICY workflow_staff_delete ON public.notifications FOR DELETE TO authenticated USING (public.portal_staff_access(''communications'',''update'') OR public.portal_staff_access(''support'',''update'') OR public.portal_staff_access(''documents'',''update'') OR public.portal_staff_access(''projects'',''update'') OR public.portal_staff_access(''finance'',''update''))';
END $$;
CREATE OR REPLACE FUNCTION public.portal_emit_notification(k text,c text,t text,b text,u text,admin_notice boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE n integer;
BEGIN
 INSERT INTO portal_notification_events(event_key) VALUES(k) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n=0 THEN RETURN; END IF;
 IF admin_notice THEN
  INSERT INTO notifications(type,title,body,time,read) VALUES('info',t,b,'Just now',false);
 ELSIF c IS NOT NULL THEN
  -- 'info' deliberately avoids creating a second support ticket.
  INSERT INTO client_notifications(client_id,title,message,type,is_read) VALUES(c,t,b,'info',false);
 END IF;
 INSERT INTO portal_push_queue(event_key,subscription_id,payload)
 SELECT k,id,jsonb_build_object('title','Netgain Studio update','body','Open your portal to view the latest update.',
  'url',CASE WHEN user_type='client' THEN '/client/dashboard?tab=notifications' ELSE u END,'tag',k)
 FROM portal_push_subscriptions WHERE (admin_notice AND user_type='admin') OR (NOT admin_notice AND user_type='client' AND client_id=c)
 ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.portal_emit_notification(text,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.portal_workflow_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r jsonb:=to_jsonb(NEW); oldr jsonb; c text; label text; k text; target text; tid text;
BEGIN
 IF TG_OP='UPDATE' THEN oldr:=to_jsonb(OLD); END IF;
 k:=TG_TABLE_NAME || ':' || (r->>'id') || ':' || txid_current()::text;
 target:='/projects';
 IF TG_TABLE_NAME='project_requirement_submissions' THEN
  label:='Requirement submitted';
 ELSIF TG_TABLE_NAME='project_approvals' THEN
  IF r->>'status' IS NOT DISTINCT FROM oldr->>'status' OR coalesce(r->>'status','') NOT IN ('Approved','Rejected') THEN RETURN NEW; END IF;
  label:='Project approval ' || lower(r->>'status');
 ELSIF TG_TABLE_NAME='support_messages' THEN
  SELECT client_id,title INTO c,tid FROM client_notifications WHERE id=(r->>'ticket_id')::uuid AND type='support';
  IF tid IS NULL THEN RETURN NEW; END IF;
  label:='New support reply'; target:='/support';
  IF r->>'sender_role'='team' THEN
   SELECT min(id) INTO c FROM crm_clients WHERE id=c OR lower(email)=lower(c) OR lower(business)=lower(c) OR lower(name)=lower(c) HAVING count(*)=1;
   IF c IS NOT NULL THEN PERFORM portal_emit_notification(k,c,label,'Your support request has a new reply.',target,false); END IF;
   RETURN NEW;
  END IF;
 ELSIF TG_TABLE_NAME='client_notifications' THEN
  IF r->>'type'<>'support' THEN RETURN NEW; END IF;
  label:='New support request'; target:='/support';
 ELSE
  IF r->>'status' IS NOT DISTINCT FROM oldr->>'status' THEN RETURN NEW; END IF;
  IF lower(coalesce(r->>'status','')) NOT IN ('signed','paid','approved','rejected','needs_revision','revision_requested','needs revision') THEN RETURN NEW; END IF;
  label:=CASE WHEN TG_TABLE_NAME='invoices' AND lower(r->>'status')='paid' THEN 'Payment received' ELSE 'Document ' || lower(r->>'status') END;
  target:='/documents/vault'; c:=r->>'client_id';
  IF c IS NOT NULL AND coalesce((r->>'published')::boolean,false) THEN
   PERFORM portal_emit_notification(k || ':client',c,label,'Update for document ' || coalesce(r->>'doc_id',r->>'id'),target,false);
  END IF;
 END IF;
 PERFORM portal_emit_notification(k,NULL,label,label || '. Open the workspace to review.',target,true);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.portal_workflow_event() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE t text; operation text; BEGIN
 FOREACH t IN ARRAY ARRAY['project_requirement_submissions','project_approvals','support_messages','client_notifications','quotations','sows','agreements','invoices'] LOOP
  operation:=CASE WHEN t IN ('project_requirement_submissions','support_messages','client_notifications') THEN 'INSERT' ELSE 'UPDATE' END;
  EXECUTE format('DROP TRIGGER IF EXISTS portal_workflow_notification ON public.%I',t);
  EXECUTE format('CREATE TRIGGER portal_workflow_notification AFTER %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.portal_workflow_event()',operation,t);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.portal_claim_push() RETURNS SETOF public.portal_push_queue
LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 UPDATE portal_push_queue q SET lease_id=gen_random_uuid(),attempts=attempts+1,available_at=now()+interval '5 minutes'
 WHERE id IN (SELECT id FROM portal_push_queue WHERE sent_at IS NULL AND attempts<8 AND available_at<=now() ORDER BY available_at LIMIT 20 FOR UPDATE SKIP LOCKED)
 RETURNING q.*;
$$;
REVOKE ALL ON FUNCTION public.portal_claim_push() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_claim_push() TO service_role;
COMMIT;
