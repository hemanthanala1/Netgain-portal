BEGIN;
CREATE TABLE IF NOT EXISTS public.portal_support_conversions (
 ticket_id uuid NOT NULL REFERENCES public.client_notifications(id) ON DELETE CASCADE,
 project_id text NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('task','requirement')),
 result_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ticket_id,project_id,kind)
);
ALTER TABLE public.portal_support_conversions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_support_conversions FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.portal_support_conversions TO service_role;
CREATE OR REPLACE FUNCTION public.portal_convert_support(p_ticket uuid,p_project text,p_kind text,p_title text,p_category text,p_actor text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ticket public.client_notifications%ROWTYPE; project public.projects%ROWTYPE;
 stack_data jsonb; milestones jsonb; audit jsonb; result_id text; owner_id text; owner_count integer; completed integer;
BEGIN
 IF coalesce(p_kind,'') NOT IN ('task','requirement') OR nullif(trim(p_title),'') IS NULL OR length(p_title)>300 THEN RAISE EXCEPTION 'Invalid conversion'; END IF;
 SELECT * INTO ticket FROM client_notifications WHERE id=p_ticket AND type='support' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ticket unavailable'; END IF;
 SELECT * INTO project FROM projects WHERE id=p_project FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Project unavailable'; END IF;
 -- Resolve legacy client labels only when they identify exactly one CRM record.
 SELECT count(*),min(id) INTO owner_count,owner_id FROM crm_clients
 WHERE lower(trim(ticket.client_id)) IN (lower(trim(id)),lower(trim(name)),lower(trim(business)),lower(trim(email)));
 IF owner_count<>1 OR project.client_id IS DISTINCT FROM owner_id THEN RAISE EXCEPTION 'Ticket and project must belong to the same client'; END IF;
 SELECT c.result_id INTO result_id FROM portal_support_conversions c WHERE ticket_id=p_ticket AND project_id=p_project AND kind=p_kind;
 IF FOUND THEN RETURN jsonb_build_object('projectId',ticket.project_id,'timeline',ticket.timeline,'resultId',result_id,'replayed',true); END IF;
 IF ticket.status='closed' THEN RAISE EXCEPTION 'Reopen the ticket before converting'; END IF;
 IF p_kind='task' THEN
  stack_data:=coalesce(nullif(project.stack,'')::jsonb,'{}'::jsonb);
  IF jsonb_typeof(stack_data)<>'object' THEN RAISE EXCEPTION 'Project milestone data needs repair'; END IF;
  milestones:=coalesce(stack_data->'milestones','[]'::jsonb);
  IF jsonb_typeof(milestones)<>'array' THEN RAISE EXCEPTION 'Project milestone data needs repair'; END IF;
  milestones:=milestones || jsonb_build_array(trim(p_title)||' (Ticket #'||left(p_ticket::text,8)||') '||chr(9203));
  SELECT count(*) INTO completed FROM jsonb_array_elements_text(milestones) m WHERE right(m,2)=' '||chr(9989);
  stack_data:=jsonb_set(jsonb_set(stack_data,'{milestones}',milestones),'{progress}',to_jsonb(round(100.0*completed/jsonb_array_length(milestones))));
  UPDATE projects SET stack=stack_data::text WHERE id=p_project;
 ELSE
  INSERT INTO project_requirements(project_id,title,description,category,priority,status)
  VALUES(p_project,trim(p_title),ticket.message,p_category,coalesce(ticket.priority,'medium'),'pending') RETURNING id::text INTO result_id;
 END IF;
 audit:=CASE WHEN jsonb_typeof(ticket.timeline)='array' THEN ticket.timeline ELSE '[]'::jsonb END;
 audit:=audit||jsonb_build_array(jsonb_build_object('event',CASE WHEN p_kind='task' THEN 'Converted to project milestone task' ELSE 'Converted to Project Requirement' END,'date',now(),'by',p_actor,'notes',trim(p_title)));
 UPDATE client_notifications SET project_id=p_project,timeline=audit,updated_at=now() WHERE id=p_ticket RETURNING timeline INTO audit;
 INSERT INTO project_activity_timeline(project_id,user_name,action,notes) VALUES(p_project,p_actor,'Support ticket converted to '||p_kind,trim(p_title));
 INSERT INTO portal_support_conversions(ticket_id,project_id,kind,result_id) VALUES(p_ticket,p_project,p_kind,result_id);
 RETURN jsonb_build_object('projectId',p_project,'timeline',audit,'resultId',result_id,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.portal_convert_support(uuid,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_convert_support(uuid,text,text,text,text,text) TO service_role;
COMMIT;
