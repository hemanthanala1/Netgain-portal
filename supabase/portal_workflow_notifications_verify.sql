-- Structural checks; does not send push messages.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['portal_push_subscriptions','portal_notification_events','portal_push_queue','push_subscriptions'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.'||t) AND relrowsecurity) THEN RAISE EXCEPTION 'RLS missing: %',t; END IF;
  IF has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Unexpected browser access: %',t; END IF;
 END LOOP;
 IF has_function_privilege('authenticated','public.portal_claim_push()','EXECUTE') OR has_function_privilege('anon','public.portal_claim_push()','EXECUTE') THEN RAISE EXCEPTION 'Public queue claim access'; END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE tgname='portal_workflow_notification' AND NOT tgisinternal) <> 8 THEN RAISE EXCEPTION 'Missing workflow triggers'; END IF;
END $$;
SELECT count(*) FILTER (WHERE sent_at IS NOT NULL) AS delivered,
 count(*) FILTER (WHERE sent_at IS NULL AND attempts<8) AS pending,
 count(*) FILTER (WHERE sent_at IS NULL AND attempts>=8) AS needs_attention
FROM public.portal_push_queue;
