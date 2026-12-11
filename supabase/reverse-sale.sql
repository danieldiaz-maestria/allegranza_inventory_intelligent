CREATE OR REPLACE FUNCTION public.allegranza_reverse_sale(p_house_id text,p_note text) RETURNS public.allegranza_houses LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_old public.allegranza_houses%rowtype; v_new public.allegranza_houses%rowtype; v_user uuid:=auth.uid();
BEGIN
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF nullif(trim(p_note),'') IS NULL THEN RAISE EXCEPTION 'Indica el motivo de la devolución'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 SELECT * INTO v_old FROM public.allegranza_houses WHERE id=p_house_id FOR UPDATE;
 IF NOT FOUND OR v_old.delivered OR v_old.status<>'vendida' THEN RAISE EXCEPTION 'La vivienda no tiene una venta comercial reversible'; END IF;
 IF EXISTS(SELECT 1 FROM public.allegranza_reservations WHERE house_id=p_house_id AND status='activa') THEN RAISE EXCEPTION 'Existen reservas activas; revisa la vivienda'; END IF;
 INSERT INTO public.allegranza_audit(house_id,actor,event,old_status,new_status,note) VALUES(p_house_id,v_user,'devolucion_venta','vendida','disponible',jsonb_build_object('motivo',left(trim(p_note),500),'precio_anterior',v_old.agreed_price_cop,'lista_anterior',v_old.list_no,'vendedor_anterior',v_old.agent_id,'fecha_venta',v_old.sold_at)::text);
 UPDATE public.allegranza_houses SET status='disponible',enabled=true,agent_id=null,agreed_price_cop=null,list_no=null,sold_at=null,reserved_at=null,status_set_by=v_user,status_changed_at=now(),updated_by=v_user,updated_at=now() WHERE id=p_house_id RETURNING * INTO v_new;
 RETURN v_new;
END $fn$;
REVOKE ALL ON FUNCTION public.allegranza_reverse_sale(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_reverse_sale(text,text) TO authenticated;
