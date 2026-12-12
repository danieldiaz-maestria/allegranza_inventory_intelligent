BEGIN;
ALTER TABLE public.allegranza_profiles DROP CONSTRAINT allegranza_profiles_role_check;
ALTER TABLE public.allegranza_profiles ADD CONSTRAINT allegranza_profiles_role_check CHECK(role IN ('admin','asesor','socio','consulta'));
CREATE OR REPLACE FUNCTION public.allegranza_set_profile_role(p_user_id uuid, p_role text, p_active boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_caller uuid := (select auth.uid());
begin
 if not (select allegranza_private.is_admin()) then raise exception 'Solo administración puede asignar roles'; end if;
 if p_role not in ('admin','asesor','socio','consulta') or p_active is null then
   raise exception 'Rol o estado inválido'; end if;
 if p_user_id=v_caller and (p_role<>'admin' or not p_active) then
   raise exception 'No puedes desactivar tu cuenta administradora'; end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'El usuario no existe'; end if;
 if p_role in ('admin','asesor','socio') and p_active and
   not exists(select 1 from auth.users where id=p_user_id and email_confirmed_at is not null) then
   raise exception 'El usuario debe verificar su correo antes de ser vendedor'; end if;
 insert into public.allegranza_profiles(user_id,role,active,email,display_name,email_verified)
 select u.id,p_role,p_active,lower(u.email),split_part(u.email,'@',1),u.email_confirmed_at is not null
 from auth.users u where u.id=p_user_id
 on conflict(user_id) do update
 set role=excluded.role,active=excluded.active,email_verified=excluded.email_verified;
 insert into public.allegranza_audit(actor,event,note)
 values(v_caller,'permiso_usuario','Perfil '||p_user_id||' → '||p_role||', '||case when p_active then 'activo' else 'inactivo' end);
end;
$function$
;
CREATE TABLE allegranza_private.partner_assignments(vendor_id uuid PRIMARY KEY REFERENCES public.allegranza_profiles(user_id) ON DELETE CASCADE, partner_id uuid NOT NULL REFERENCES public.allegranza_profiles(user_id) ON DELETE CASCADE, assigned_at timestamptz NOT NULL DEFAULT now(), CHECK(vendor_id<>partner_id));
CREATE TABLE allegranza_private.partner_sales(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,house_id text NOT NULL,vendor_id uuid,partner_id uuid,price numeric,sold_at timestamptz NOT NULL,reversed_at timestamptz);
CREATE UNIQUE INDEX partner_one_current_sale ON allegranza_private.partner_sales(house_id) WHERE reversed_at IS NULL;
CREATE TABLE allegranza_private.partner_goals(partner_id uuid NOT NULL REFERENCES public.allegranza_profiles(user_id) ON DELETE CASCADE,goal_month date NOT NULL,target integer NOT NULL CHECK(target>=0),PRIMARY KEY(partner_id,goal_month));
ALTER TABLE allegranza_private.partner_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE allegranza_private.partner_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE allegranza_private.partner_goals ENABLE ROW LEVEL SECURITY;
INSERT INTO allegranza_private.partner_sales(house_id,vendor_id,price,sold_at) SELECT id,agent_id,agreed_price_cop,coalesce(sold_at,status_changed_at,now()) FROM public.allegranza_houses WHERE status='vendida' AND NOT delivered;
CREATE FUNCTION allegranza_private.capture_partner_sale() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.delivered THEN RETURN NEW; END IF;
 IF NEW.status='vendida' AND OLD.status<>'vendida' THEN
 INSERT INTO allegranza_private.partner_sales(house_id,vendor_id,partner_id,price,sold_at) VALUES(NEW.id,NEW.agent_id,(SELECT partner_id FROM allegranza_private.partner_assignments WHERE vendor_id=NEW.agent_id),NEW.agreed_price_cop,coalesce(NEW.sold_at,now()));
 ELSIF OLD.status='vendida' AND NEW.status<>'vendida' THEN UPDATE allegranza_private.partner_sales SET reversed_at=now() WHERE house_id=NEW.id AND reversed_at IS NULL;
 ELSIF NEW.status='vendida' AND NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
 UPDATE allegranza_private.partner_sales SET vendor_id=NEW.agent_id,partner_id=(SELECT partner_id FROM allegranza_private.partner_assignments WHERE vendor_id=NEW.agent_id) WHERE house_id=NEW.id AND reversed_at IS NULL;
 END IF; RETURN NEW;
END $f$;
CREATE TRIGGER capture_partner_sale AFTER UPDATE ON public.allegranza_houses FOR EACH ROW EXECUTE FUNCTION allegranza_private.capture_partner_sale();
CREATE FUNCTION public.allegranza_partner_assign(p_vendor uuid,p_partner uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=p_vendor AND role='asesor') THEN RAISE EXCEPTION 'Vendedor inválido'; END IF;
 IF p_partner IS NULL THEN DELETE FROM allegranza_private.partner_assignments WHERE vendor_id=p_vendor;
 ELSE
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=p_partner AND role='socio' AND active AND email_verified) THEN RAISE EXCEPTION 'Socio inválido'; END IF;
 INSERT INTO allegranza_private.partner_assignments(vendor_id,partner_id) VALUES(p_vendor,p_partner) ON CONFLICT(vendor_id) DO UPDATE SET partner_id=excluded.partner_id,assigned_at=now();
 END IF;
 INSERT INTO public.allegranza_audit(actor,event,note) VALUES(auth.uid(),'equipo_socio',p_vendor::text||' → '||coalesce(p_partner::text,'Sin socio'));
END $f$;
CREATE FUNCTION public.allegranza_partner_admin() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 RETURN jsonb_build_object('assignments',coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM allegranza_private.partner_assignments a),'[]'),'goals',coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM allegranza_private.partner_goals g),'[]'));
END $f$;
CREATE FUNCTION public.allegranza_partner_goal(p_partner uuid,p_month date,p_target integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=p_partner AND role='socio') OR p_target IS NULL OR p_target<0 OR p_month IS NULL THEN RAISE EXCEPTION 'Meta inválida'; END IF;
 INSERT INTO allegranza_private.partner_goals VALUES(p_partner,date_trunc('month',p_month)::date,p_target) ON CONFLICT(partner_id,goal_month) DO UPDATE SET target=excluded.target;
 INSERT INTO public.allegranza_audit(actor,event,note) VALUES(auth.uid(),'meta_socio',p_partner::text||' · '||p_month::text||' · '||p_target::text);
END $f$;
CREATE FUNCTION public.allegranza_partner_dashboard(p_from date DEFAULT NULL,p_to date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE u uuid:=auth.uid(); result jsonb; lo timestamptz:=coalesce(p_from,'1900-01-01'::date)::timestamp AT TIME ZONE 'America/Bogota'; hi timestamptz:=(coalesce(p_to,'9999-12-30'::date)+1)::timestamp AT TIME ZONE 'America/Bogota';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles p JOIN auth.users a ON a.id=p.user_id WHERE p.user_id=u AND p.role='socio' AND p.active AND a.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Solo socios activos verificados'; END IF;
 IF hi<=lo THEN RAISE EXCEPTION 'Periodo inválido'; END IF;
 WITH sales AS (SELECT * FROM allegranza_private.partner_sales WHERE sold_at>=lo AND sold_at<hi),
 partners AS (SELECT user_id id,display_name name FROM public.allegranza_profiles WHERE role='socio' OR user_id IN (SELECT partner_id FROM sales) UNION SELECT NULL,'Sin socio asignado'),
 team AS (SELECT p.user_id id,p.display_name name,p.active FROM public.allegranza_profiles p JOIN allegranza_private.partner_assignments a ON a.vendor_id=p.user_id WHERE a.partner_id=u AND p.role='asesor'),
 stats AS (SELECT t.*, (SELECT count(*) FROM sales s WHERE s.vendor_id=t.id AND s.partner_id=u AND s.reversed_at IS NULL) sold,(SELECT coalesce(sum(price),0) FROM sales s WHERE s.vendor_id=t.id AND s.partner_id=u AND s.reversed_at IS NULL) value,(SELECT count(*) FROM sales s WHERE s.vendor_id=t.id AND s.partner_id=u AND s.reversed_at IS NOT NULL) reversed,(SELECT count(*) FROM public.allegranza_houses h WHERE h.status='separada' AND h.hold_until>now() AND h.hold_owner=t.id) held,(SELECT count(*) FROM public.allegranza_reservations r WHERE r.status='activa' AND r.advisor_id=t.id) reserved FROM team t)
 SELECT jsonb_build_object(
 'team',coalesce((SELECT jsonb_agg(to_jsonb(stats) ORDER BY sold DESC,name) FROM stats),'[]'),
 'comparison',coalesce((SELECT jsonb_agg(jsonb_build_object('name',p.name,'mine',p.id=u,'sold',(SELECT count(*) FROM sales s WHERE s.partner_id IS NOT DISTINCT FROM p.id AND s.reversed_at IS NULL),'value',(SELECT coalesce(sum(price),0) FROM sales s WHERE s.partner_id IS NOT DISTINCT FROM p.id AND s.reversed_at IS NULL))) FROM partners p),'[]'),
 'sales',coalesce((SELECT jsonb_agg(jsonb_build_object('house',s.house_id,'vendor',coalesce(p.display_name,'Sin vendedor'),'price',s.price,'sold_at',s.sold_at,'reversed_at',s.reversed_at) ORDER BY s.sold_at DESC) FROM sales s LEFT JOIN public.allegranza_profiles p ON p.user_id=s.vendor_id WHERE s.partner_id=u),'[]'),
 'monthly',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY period_key) FROM (SELECT to_char(sold_at AT TIME ZONE 'America/Bogota','YYYY-MM') AS period_key,count(*) FILTER(WHERE partner_id=u AND reversed_at IS NULL) mine,count(*) FILTER(WHERE reversed_at IS NULL) total FROM sales GROUP BY 1) m),'[]'),
 'goals',coalesce((SELECT jsonb_agg(jsonb_build_object('month',goal_month,'target',target)) FROM allegranza_private.partner_goals WHERE partner_id=u),'[]'),
 'prices',(SELECT jsonb_agg(to_jsonb(p) ORDER BY list_no,area_m2) FROM public.allegranza_prices p),
 'tier',allegranza_private.global_tier(),
 'houses',(SELECT jsonb_agg(jsonb_build_object('id',h.id,'block',h.block,'unit_no',h.unit_no,'stage',h.stage,'area_m2',h.area_m2,'enabled',h.enabled,'delivered',h.delivered,'status',h.status,'hold_until',h.hold_until,'list_no',h.list_no,'agreed_price_cop',CASE WHEN h.status='vendida' AND NOT h.delivered THEN h.agreed_price_cop END,'hold_price',h.hold_price) ORDER BY h.id) FROM public.allegranza_houses h),
 'historical_separations',(SELECT count(*) FROM public.allegranza_audit a JOIN team t ON t.id=a.actor WHERE a.event='separacion' AND a.created_at>=lo AND a.created_at<hi),
 'historical_reservations',(SELECT count(*) FROM public.allegranza_reservations r JOIN team t ON t.id=r.advisor_id WHERE r.created_at>=lo AND r.created_at<hi)
 ) INTO result; RETURN result;
END $f$;
REVOKE ALL ON FUNCTION public.allegranza_partner_assign(uuid,uuid),public.allegranza_partner_admin(),public.allegranza_partner_goal(uuid,date,integer),public.allegranza_partner_dashboard(date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_partner_assign(uuid,uuid),public.allegranza_partner_admin(),public.allegranza_partner_goal(uuid,date,integer),public.allegranza_partner_dashboard(date,date) TO authenticated;
REVOKE ALL ON FUNCTION allegranza_private.capture_partner_sale() FROM PUBLIC,anon,authenticated;
COMMIT;