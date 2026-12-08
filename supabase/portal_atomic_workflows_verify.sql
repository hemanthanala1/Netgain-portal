DO $$ DECLARE signature text; BEGIN
 FOREACH signature IN ARRAY ARRAY['public.portal_sign_document(text,text,text,text,jsonb,jsonb,text)','public.portal_support_action(uuid,text[],text,text,text,text,jsonb,uuid,text,boolean)'] LOOP
  IF to_regprocedure(signature) IS NULL THEN RAISE EXCEPTION 'Missing function %',signature; END IF;
  IF has_function_privilege('anon',signature,'EXECUTE') OR has_function_privilege('authenticated',signature,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected public function access'; END IF;
  IF NOT has_function_privilege('service_role',signature,'EXECUTE') THEN RAISE EXCEPTION 'Service access missing'; END IF;
 END LOOP;
END $$;
-- Report pre-existing duplicate signatures for review; this migration does not delete them.
SELECT document_type,document_id,document_version,count(*) FROM public.document_signatures
GROUP BY document_type,document_id,document_version HAVING count(*)>1;
