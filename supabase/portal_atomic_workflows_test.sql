-- SQL Editor regression test. Every fixture/change is rolled back; no push is sent.
BEGIN;
DO $$
DECLARE fixture text:='atomic-test-'||gen_random_uuid()::text; ticket uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); snap jsonb; sig jsonb; first_result jsonb; replay jsonb; n integer;
BEGIN
 INSERT INTO public.crm_clients(id,name) VALUES(fixture,'Atomic Test');
 INSERT INTO public.quotations(id,doc_id,client,client_id,amount,status,published,version) VALUES(fixture,fixture,'Atomic Test',fixture,1,'sent',true,1);
 SELECT to_jsonb(q) INTO snap FROM public.quotations q WHERE id=fixture;
 sig:=jsonb_build_object('client_name','Atomic Test','email','test@example.invalid','signature_type','typed','signature_text','Test','agreement_accepted',true,'verification_id','CERT-'||fixture,'document_hash','test-only');
 BEGIN
  PERFORM public.portal_sign_document('Quotation',fixture,fixture,NULL,snap||'{"amount":999}'::jsonb,sig,fixture);
  RAISE EXCEPTION 'Expected stale snapshot rejection' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.document_signatures WHERE document_id=fixture) THEN RAISE EXCEPTION 'Stale request wrote a signature'; END IF;
 first_result:=public.portal_sign_document('Quotation',fixture,fixture,NULL,snap,sig,fixture);
 replay:=public.portal_sign_document('Quotation',fixture,fixture,NULL,snap,sig,fixture);
 IF first_result->>'verificationId' IS DISTINCT FROM replay->>'verificationId' OR replay->>'replayed'<>'true' THEN RAISE EXCEPTION 'Signing replay failed'; END IF;
 SELECT count(*) INTO n FROM public.document_signatures WHERE document_id=fixture;
 IF n<>1 THEN RAISE EXCEPTION 'Duplicate signatures'; END IF;
 SELECT count(*) INTO n FROM public.document_versions WHERE document_id=fixture;
 IF n<>1 THEN RAISE EXCEPTION 'Version snapshot missing'; END IF;
 INSERT INTO public.client_notifications(id,client_id,title,message,type,status) VALUES(ticket,fixture,'Test','Test','support','open');
 PERFORM public.portal_support_action(ticket,ARRAY[fixture],fixture,'Atomic Test','client','Reply','[]'::jsonb,req,'reply',false);
 PERFORM public.portal_support_action(ticket,ARRAY[fixture],fixture,'Atomic Test','client','Reply','[]'::jsonb,req,'reply',false);
 SELECT count(*) INTO n FROM public.support_messages WHERE ticket_id=ticket;
 IF n<>1 THEN RAISE EXCEPTION 'Duplicate replies'; END IF;
 PERFORM public.portal_support_action(ticket,ARRAY[fixture],fixture,'Atomic Test','client','','[]'::jsonb,NULL,'close',false);
 PERFORM public.portal_support_action(ticket,ARRAY[fixture],fixture,'Atomic Test','client','Reply','[]'::jsonb,req,'reply',false);
 IF (SELECT status FROM public.client_notifications WHERE id=ticket)<>'closed' THEN RAISE EXCEPTION 'Reply replay reopened a closed ticket'; END IF;
 RAISE NOTICE 'Atomic workflow regression checks passed; fixtures will roll back.';
END $$;
ROLLBACK;
