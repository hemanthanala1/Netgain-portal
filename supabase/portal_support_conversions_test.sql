-- Run after portal_support_conversions.sql. All test data is rolled back.
BEGIN;
DO $$
DECLARE fixture text:='conversion-test-'||gen_random_uuid(); ticket uuid:=gen_random_uuid(); result jsonb; n integer;
BEGIN
 IF has_function_privilege('authenticated','public.portal_convert_support(uuid,text,text,text,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.portal_convert_support(uuid,text,text,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Public RPC access'; END IF;
 IF NOT has_function_privilege('service_role','public.portal_convert_support(uuid,text,text,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Missing service access'; END IF;
 INSERT INTO crm_clients(id,name) VALUES(fixture,fixture),(fixture||'-other',fixture||'-other');
 INSERT INTO projects(id,doc_id,title,client,client_id,stack) VALUES(fixture,fixture,'Test',fixture,fixture,'{"milestones":["Existing"],"budget":12}'),(fixture||'-other',fixture||'-other','Other',fixture||'-other',fixture||'-other','{}');
 INSERT INTO client_notifications(id,client_id,title,message,type,status) VALUES(ticket,fixture,'Test','Details','support','open');
 BEGIN
  PERFORM portal_convert_support(ticket,fixture||'-other','task','Test','','Tester');
  RAISE EXCEPTION 'Expected client mismatch rejection' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL;
 END;
 PERFORM portal_convert_support(ticket,fixture,'task','Test','','Tester');
 result:=portal_convert_support(ticket,fixture,'task','Test','','Tester');
 IF result->>'replayed'<>'true' THEN RAISE EXCEPTION 'Task replay failed'; END IF;
 SELECT jsonb_array_length(stack::jsonb->'milestones') INTO n FROM projects WHERE id=fixture;
 IF n<>2 THEN RAISE EXCEPTION 'Milestones lost or duplicated'; END IF;
 IF (SELECT stack::jsonb->>'budget' FROM projects WHERE id=fixture)<>'12' THEN RAISE EXCEPTION 'Project metadata lost'; END IF;
 PERFORM portal_convert_support(ticket,fixture,'requirement','Test','Functional','Tester');
 PERFORM portal_convert_support(ticket,fixture,'requirement','Test','Functional','Tester');
 SELECT count(*) INTO n FROM project_requirements WHERE project_id=fixture;
 IF n<>1 THEN RAISE EXCEPTION 'Duplicate requirements'; END IF;
 SELECT count(*) INTO n FROM project_activity_timeline WHERE project_id=fixture;
 IF n<>2 THEN RAISE EXCEPTION 'Incorrect project audit count'; END IF;
 SELECT jsonb_array_length(timeline) INTO n FROM client_notifications WHERE id=ticket;
 IF n<>2 THEN RAISE EXCEPTION 'Incorrect ticket audit count'; END IF;
END $$;
ROLLBACK;
