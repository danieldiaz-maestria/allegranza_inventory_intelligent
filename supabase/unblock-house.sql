CREATE OR REPLACE FUNCTION public.allegranza_unblock_house(p_house_id text,p_note text DEFAULT NULL) RETURNS public.allegranza_houses LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE h public.allegranza_houses%rowtype; u uuid:=auth.uid();
BEGIN
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 SELECT * INTO h FROM public.allegranza_houses WHERE id=p_house_id FOR UPDATE;
 IF NOT FOUND OR h.delivered OR h.status<>'bloqueada' THEN RAISE EXCEPTION 'Vivienda no desbloqueable'; END IF;
 UPDATE public.allegranza_houses SET status=CASE WHEN enabled THEN 'disponible' ELSE 'pendiente' END,updated_at=now(),updated_by=u,status_set_by=u,status_changed_at=now() WHERE id=p_house_id RETURNING * INTO h;
 INSERT INTO public.allegranza_audit(house_id,actor,event,old_status,new_status,note) VALUES(h.id,u,'desbloqueo','bloqueada',h.status,left(coalesce(p_note,''),500));
 RETURN h;
END $fn$;
REVOKE ALL ON FUNCTION public.allegranza_unblock_house(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_unblock_house(text,text) TO authenticated;