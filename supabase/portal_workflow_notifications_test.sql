-- SQL Editor regression test. All fixture notifications and queue entries roll back.
-- No browser push is sent; a concurrent dispatcher cannot see uncommitted fixtures.
BEGIN;
CREATE TEMP TABLE invoices(id text,status text,client_id text,published boolean,doc_id text);
CREATE TRIGGER test_invoice_workflow AFTER UPDATE ON pg_temp.invoices FOR EACH ROW EXECUTE FUNCTION public.portal_workflow_event();
CREATE TEMP TABLE project_approvals(id text,status text);
CREATE TRIGGER test_approval_workflow AFTER UPDATE ON pg_temp.project_approvals FOR EACH ROW EXECUTE FUNCTION public.portal_workflow_event();
DO $$
DECLARE fixture text:=gen_random_uuid()::text; n integer;
BEGIN
 INSERT INTO pg_temp.invoices VALUES(fixture,'sent',NULL,false,'TEST');
 UPDATE pg_temp.invoices SET status='paid' WHERE id=fixture;
 UPDATE pg_temp.invoices SET status='paid' WHERE id=fixture;
 SELECT count(*) INTO n FROM public.portal_notification_events WHERE event_key LIKE 'invoices:'||fixture||':%';
 IF n<>1 THEN RAISE EXCEPTION 'Repeated payment transition was not deduplicated'; END IF;
 INSERT INTO pg_temp.project_approvals VALUES(fixture,'Pending');
 UPDATE pg_temp.project_approvals SET status='Approved' WHERE id=fixture;
 UPDATE pg_temp.project_approvals SET status='Approved' WHERE id=fixture;
 SELECT count(*) INTO n FROM public.portal_notification_events WHERE event_key LIKE 'project_approvals:'||fixture||':%';
 IF n<>1 THEN RAISE EXCEPTION 'Repeated approval was not deduplicated'; END IF;
 RAISE NOTICE 'Payment and approval transition checks passed; fixtures will roll back.';
END $$;
ROLLBACK;
