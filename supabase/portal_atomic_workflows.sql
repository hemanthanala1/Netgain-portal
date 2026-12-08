BEGIN;
ALTER TABLE public.document_signatures ADD COLUMN IF NOT EXISTS request_key text;
ALTER TABLE public.document_signatures ADD COLUMN IF NOT EXISTS signature_font text;
ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS request_key uuid;
CREATE UNIQUE INDEX IF NOT EXISTS support_reply_request ON public.support_messages(ticket_id,sender_id,request_key) WHERE request_key IS NOT NULL;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['quotations','invoices','sows','agreements','prds','marketing_reports','proposals','contracts'] LOOP
  IF to_regclass('public.'||t) IS NOT NULL THEN
   EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS signed_by text, ADD COLUMN IF NOT EXISTS signed_at timestamptz, ADD COLUMN IF NOT EXISTS is_locked boolean DEFAULT false, ADD COLUMN IF NOT EXISTS history jsonb DEFAULT ''[]''::jsonb',t);
  END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.portal_sign_document(p_type text,p_id text,p_client_id text,p_token text,p_expected jsonb,p_signature jsonb,p_request_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t text; d jsonb; final_doc jsonb; v integer; sig public.document_signatures%ROWTYPE; stamp timestamptz:=now(); history jsonb;
BEGIN
 t:=CASE p_type WHEN 'Quotation' THEN 'quotations' WHEN 'Invoice' THEN 'invoices' WHEN 'SOW' THEN 'sows' WHEN 'Agreement' THEN 'agreements' WHEN 'PRD' THEN 'prds' WHEN 'Marketing' THEN 'marketing_reports' WHEN 'Proposal' THEN 'proposals' WHEN 'Contract' THEN 'contracts' END;
 IF t IS NULL THEN RAISE EXCEPTION 'Unsupported document' USING ERRCODE='P0001'; END IF;
 EXECUTE format('SELECT to_jsonb(d) FROM public.%I d WHERE id::text=$1 FOR UPDATE',t) INTO d USING p_id;
 IF d IS NULL OR coalesce((d->>'published')::boolean,false)=false OR d->>'visibility_status'='hidden' THEN RAISE EXCEPTION 'Document unavailable'; END IF;
 IF p_token IS NOT NULL THEN
  PERFORM 1 FROM document_tokens WHERE token=p_token AND document_id=p_id AND document_type=p_type AND status IN ('active','used') AND expires_at>now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Signing link unavailable'; END IF;
 ELSIF p_client_id IS NULL OR d->>'client_id' IS DISTINCT FROM p_client_id THEN RAISE EXCEPTION 'Document ownership changed'; END IF;
 v:=coalesce((d->>'version')::integer,1);
 SELECT * INTO sig FROM document_signatures WHERE document_id=p_id AND document_type=p_type AND document_version=v AND request_key=p_request_key LIMIT 1;
 IF FOUND AND coalesce((d->>'is_locked')::boolean,false) THEN
  RETURN jsonb_build_object('verificationId',sig.verification_id,'signedAt',sig.created_at,'replayed',true);
 END IF;
 IF coalesce((d->>'is_locked')::boolean,false) OR lower(coalesce(d->>'status',''))='signed' THEN RAISE EXCEPTION 'Document already signed'; END IF;
 IF EXISTS(SELECT 1 FROM document_signatures WHERE document_id=p_id AND document_type=p_type AND document_version=v) THEN RAISE EXCEPTION 'This version already has a signature; create a new version'; END IF;
 IF p_token IS NOT NULL AND NOT EXISTS(SELECT 1 FROM document_tokens WHERE token=p_token AND status='active') THEN RAISE EXCEPTION 'Signing link already used'; END IF;
 IF d IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Document changed; reload before signing'; END IF;
 IF p_signature->>'signature_type' NOT IN ('typed','drawn') OR p_signature->>'agreement_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Invalid signature'; END IF;
 INSERT INTO document_signatures(document_type,document_id,client_name,company,email,phone,signature_type,signature_image,signature_text,signature_font,browser,operating_system,device_type,ip_address,document_version,created_by,document_hash,agreement_accepted,verification_id,request_key)
 VALUES(p_type,p_id,p_signature->>'client_name',p_signature->>'company',p_signature->>'email',p_signature->>'phone',p_signature->>'signature_type',p_signature->>'signature_image',p_signature->>'signature_text',p_signature->>'signature_font',p_signature->>'browser',p_signature->>'operating_system',p_signature->>'device_type',p_signature->>'ip_address',v,p_signature->>'created_by',p_signature->>'document_hash',true,p_signature->>'verification_id',p_request_key);
 history:=CASE WHEN jsonb_typeof(d->'history')='array' THEN d->'history' ELSE '[]'::jsonb END;
 history:=history || jsonb_build_array(jsonb_build_object('date',stamp,'action','Client signed via Netgain E-Sign ('||(p_signature->>'verification_id')||')'));
 EXECUTE format('UPDATE public.%I AS signed_doc SET status=''signed'',is_locked=true,signed_at=$2,signed_by=$3,history=$4 WHERE id::text=$1 RETURNING to_jsonb(signed_doc)',t) INTO final_doc USING p_id,stamp,p_signature->>'client_name',history;
 INSERT INTO document_timeline(document_type,document_id,event,user_name,notes) VALUES
 (p_type,p_id,'signed',p_signature->>'client_name','E-signature recorded'),
 (p_type,p_id,'completed','System','Verification ID: '||(p_signature->>'verification_id'));
 INSERT INTO document_versions(document_type,document_id,version,document_data,created_by) VALUES(p_type,p_id,v,final_doc,p_signature->>'client_name')
 ON CONFLICT(document_type,document_id,version) DO UPDATE SET document_data=excluded.document_data,created_by=excluded.created_by;
 UPDATE document_tokens SET status='used' WHERE document_id=p_id AND document_type=p_type AND status='active';
 RETURN jsonb_build_object('verificationId',p_signature->>'verification_id','signedAt',stamp,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.portal_sign_document(text,text,text,text,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_sign_document(text,text,text,text,jsonb,jsonb,text) TO service_role;
CREATE OR REPLACE FUNCTION public.portal_support_action(p_ticket uuid,p_keys text[],p_actor_id text,p_actor_name text,p_role text,p_message text,p_attachments jsonb,p_request uuid,p_action text,p_wait boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ticket public.client_notifications%ROWTYPE; existing public.support_messages%ROWTYPE; next_status text; audit jsonb;
BEGIN
 SELECT * INTO ticket FROM client_notifications WHERE id=p_ticket AND type='support' FOR UPDATE;
 IF NOT FOUND OR coalesce(p_role,'') NOT IN ('client','team') OR (p_role='client' AND NOT coalesce(ticket.client_id=ANY(p_keys),false)) THEN RAISE EXCEPTION 'Ticket unavailable'; END IF;
 IF p_action='reply' THEN
  IF p_request IS NULL OR nullif(p_actor_id,'') IS NULL OR (coalesce(length(trim(p_message)),0)=0 AND coalesce(jsonb_array_length(p_attachments),0)=0) THEN RAISE EXCEPTION 'Invalid reply'; END IF;
  SELECT * INTO existing FROM support_messages WHERE ticket_id=p_ticket AND sender_id=p_actor_id AND request_key=p_request;
  IF FOUND THEN
   IF existing.message IS DISTINCT FROM p_message OR existing.attachments IS DISTINCT FROM p_attachments THEN RAISE EXCEPTION 'Retry payload changed'; END IF;
   RETURN jsonb_build_object('status',ticket.status,'timeline',ticket.timeline,'replayed',true);
  END IF;
  IF ticket.status='closed' THEN RAISE EXCEPTION 'Ticket is closed'; END IF;
  INSERT INTO support_messages(ticket_id,sender_id,sender_name,sender_role,message,attachments,request_key) VALUES(p_ticket,p_actor_id,p_actor_name,p_role,p_message,p_attachments,p_request);
  next_status:=CASE WHEN p_role='client' THEN 'waiting_for_team' WHEN p_wait THEN 'waiting_for_client' ELSE 'in_progress' END;
 ELSIF p_action='close' THEN
  IF ticket.status='closed' THEN RETURN jsonb_build_object('status','closed','timeline',ticket.timeline,'replayed',true); END IF;
  next_status:='closed';
 ELSE RAISE EXCEPTION 'Invalid support action'; END IF;
 audit:=CASE WHEN jsonb_typeof(ticket.timeline)='array' THEN ticket.timeline ELSE '[]'::jsonb END;
 audit:=audit || jsonb_build_array(jsonb_build_object('event',CASE WHEN p_action='close' THEN 'Request closed' ELSE 'Reply sent' END,'date',now(),'by',p_actor_name));
 UPDATE client_notifications SET reply=CASE WHEN p_action='reply' THEN p_message ELSE reply END,status=next_status,is_read=(p_role='team'),updated_at=now(),timeline=audit WHERE id=p_ticket;
 RETURN jsonb_build_object('status',next_status,'timeline',audit,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.portal_support_action(uuid,text[],text,text,text,text,jsonb,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_support_action(uuid,text[],text,text,text,text,jsonb,uuid,text,boolean) TO service_role;
-- Preserve concurrent audit additions from remaining staff ticket metadata editors.
CREATE OR REPLACE FUNCTION public.portal_preserve_support_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE prior jsonb; incoming jsonb;
BEGIN
 IF OLD.type<>'support' THEN RETURN NEW; END IF;
 prior:=CASE WHEN jsonb_typeof(OLD.timeline)='array' THEN OLD.timeline ELSE '[]'::jsonb END;
 incoming:=CASE WHEN jsonb_typeof(NEW.timeline)='array' THEN NEW.timeline ELSE '[]'::jsonb END;
 SELECT prior || coalesce(jsonb_agg(e.value ORDER BY e.ordinality),'[]'::jsonb) INTO NEW.timeline
 FROM jsonb_array_elements(incoming) WITH ORDINALITY e(value,ordinality)
 WHERE NOT prior @> jsonb_build_array(e.value);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS portal_preserve_support_audit ON public.client_notifications;
CREATE TRIGGER portal_preserve_support_audit BEFORE UPDATE ON public.client_notifications
FOR EACH ROW EXECUTE FUNCTION public.portal_preserve_support_audit();
REVOKE ALL ON FUNCTION public.portal_preserve_support_audit() FROM PUBLIC,anon,authenticated;
COMMIT;
