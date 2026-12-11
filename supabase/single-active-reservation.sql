BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS allegranza_one_active_reservation_per_house ON public.allegranza_reservations(house_id) WHERE status='activa';
CREATE OR REPLACE FUNCTION public.allegranza_change_status(p_house_id text, p_new_status text, p_sale_price numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS allegranza_houses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=(select auth.uid());v_role text;
 v_old public.allegranza_houses%rowtype;v_new public.allegranza_houses%rowtype;
 v_price numeric;v_agent uuid;v_next smallint;v_count integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();

 select role into v_role from public.allegranza_profiles where user_id=v_user and active;
 if v_role not in ('admin','asesor') or v_role is null then raise exception 'Cuenta no autorizada';end if;
 if p_new_status not in ('pendiente','disponible','reservada','vendida','bloqueada')
     or p_new_status is null then raise exception 'Estado no válido';end if;
 if p_new_status='reservada' then raise exception 'Utiliza el registro de reserva única';end if;
 if v_role<>'admin' and p_new_status not in ('vendida','disponible') then
    raise exception 'Solo administración puede realizar esta operación';end if;
 select * into v_old from public.allegranza_houses where id=p_house_id for update;
 if not found then raise exception 'Vivienda inexistente';end if;
 if v_old.delivered then raise exception 'Vivienda entregada no comercializable';end if;
 if v_old.status='separada' THEN RAISE EXCEPTION 'Utiliza la operación de confirmar separación'; END IF;
 if p_new_status=v_old.status then raise exception 'Ya tiene este estado';end if;
 select count(*) into v_count from public.allegranza_reservations where house_id=p_house_id and status='activa';
 if v_count>0 then raise exception 'La vivienda tiene reservas activas. Gestiona o vende una reserva específica';end if;
 if v_old.status='vendida' then raise exception 'La reversión de ventas requiere revisión administrativa del histórico de precios';end if;
 if v_old.status='bloqueada' and v_role<>'admin' then raise exception 'Vivienda bloqueada';end if;
 if v_role='asesor' and p_new_status='disponible' then
    raise exception 'Libera las reservas desde Mis viviendas';end if;
 if not v_old.enabled and p_new_status in ('disponible','vendida') then
    raise exception 'La vivienda no está habilitada';end if;
 if p_new_status='vendida' then
   if v_old.status='bloqueada' then raise exception 'Vivienda bloqueada';end if;
   if allegranza_private.global_free_slots()<=0 then raise exception 'Cupo comercial agotado o reservado';end if;
   select price_cop into v_price from public.allegranza_prices where list_no=allegranza_private.global_tier() and area_m2=v_old.area_m2;
   if p_sale_price is not null and p_sale_price<>v_price then raise exception 'El precio vigente ha cambiado. Actualiza la vivienda';end if;
   if v_price is null or v_price<=0 then raise exception 'Precio inválido';end if;
 else v_price:=null;end if;
 v_agent:=case when p_new_status='vendida' and v_role='asesor' then v_user else null end;
 update public.allegranza_houses set
  status=p_new_status,agent_id=v_agent,agreed_price_cop=v_price,list_no=case when p_new_status='vendida' then allegranza_private.global_tier() else null end,
  reserved_at=null,sold_at=case when p_new_status='vendida' then now() else null end,
  status_set_by=v_user,status_changed_at=now(),updated_by=v_user,updated_at=now()
 where id=p_house_id returning * into v_new;
 insert into public.allegranza_audit(house_id,actor,event,old_status,new_status,note)
 values(p_house_id,v_user,'estado',v_old.status,p_new_status,left(coalesce(p_note,''),500));
 if p_new_status='vendida' then perform allegranza_private.record_global_threshold(v_user);end if;
 return v_new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.allegranza_create_reservation(p_house_id text, p_advisor_id uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text)
 RETURNS allegranza_reservations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=(select auth.uid());v_role text;v_assigned uuid;
 v_house public.allegranza_houses%rowtype;
 v_count integer;v_price numeric;v_tier smallint;v_res public.allegranza_reservations%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();

 select role into v_role from public.allegranza_profiles where user_id=v_user and active;
 if v_role not in ('admin','asesor') or v_role is null then raise exception 'No autorizado'; end if;
 if v_role='asesor' then
  if p_advisor_id is not null and p_advisor_id<>v_user then raise exception 'No puedes reservar para otro asesor'; end if;
  v_assigned:=v_user;
 else
  v_assigned:=p_advisor_id;
 end if;
 if v_assigned is null then raise exception 'Selecciona un vendedor responsable'; end if;
 if not exists (
   select 1 from public.allegranza_profiles p join auth.users u on u.id=p.user_id
   where p.user_id=v_assigned and p.role='asesor' and p.active and u.email_confirmed_at is not null
 ) then raise exception 'El vendedor seleccionado no está activo o verificado'; end if;
 select * into v_house from public.allegranza_houses where id=p_house_id for update;
 if not found then raise exception 'La vivienda no existe'; end if;
 if not v_house.enabled or v_house.status in ('vendida','bloqueada') then
  raise exception 'La vivienda no está habilitada para reservas'; end if;
 if exists(select 1 from public.allegranza_reservations
            where house_id=p_house_id and advisor_id=v_assigned and status='activa') then
  raise exception 'Este vendedor ya tiene una reserva activa sobre la vivienda';end if;
 select count(*) into v_count from public.allegranza_reservations where house_id=p_house_id and status='activa';
 if v_count>=1 then raise exception 'Ya existe una reserva activa para esta vivienda'; end if;
 if v_house.status='separada' THEN RAISE EXCEPTION 'Utiliza la operación de confirmar separación'; END IF;
 
 if v_house.delivered then raise exception 'Vivienda no comercializable';end if;
 if v_count=0 and allegranza_private.global_free_slots()<=0 then raise exception 'Cupo comercial agotado o reservado';end if;
 v_tier:=allegranza_private.global_tier();
 select price_cop into v_price from public.allegranza_prices where list_no=v_tier and area_m2=v_house.area_m2;
 if v_price is null then raise exception 'No existe precio vigente';end if;
 insert into public.allegranza_reservations(house_id,advisor_id,created_by,note,locked_price_cop,price_list_no)
 values(p_house_id,v_assigned,v_user,left(coalesce(p_note,''),500),v_price,v_tier) returning * into v_res;
 update public.allegranza_houses
   set status='reservada',agent_id=v_assigned,reserved_at=coalesce(reserved_at,now()),
       status_set_by=v_user,status_changed_at=now(),updated_by=v_user,updated_at=now()
   where id=p_house_id;
 insert into public.allegranza_audit(house_id,actor,event,old_status,new_status,note)
 values(p_house_id,v_user,'reserva_creada',v_house.status,'reservada',
   'Reserva #'||v_res.id||' · asesor '||v_assigned||' · '||left(coalesce(p_note,''),350));
 return v_res;
end;
$function$;

CREATE OR REPLACE FUNCTION public.allegranza_extend_hold(p_house_id text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE d timestamptz; BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();
 UPDATE public.allegranza_houses SET hold_until=hold_until+interval '48 hours',updated_at=now() WHERE id=p_house_id AND status='separada' RETURNING hold_until INTO d;
 IF NOT FOUND THEN RAISE EXCEPTION 'Separación no vigente'; END IF;
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(p_house_id,auth.uid(),'extension_separacion','48 horas adicionales'); RETURN d; END $function$;

CREATE OR REPLACE FUNCTION public.allegranza_resolve_hold(p_house_id text, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE h public.allegranza_houses%rowtype; u uuid:=auth.uid(); owner_role text;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 IF p_action NOT IN ('release','reserve','sell') THEN RAISE EXCEPTION 'Acción inválida'; END IF;
 PERFORM allegranza_private.expire_holds();
 SELECT * INTO h FROM public.allegranza_houses WHERE id=p_house_id AND status='separada' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Separación no vigente'; END IF;
 SELECT role INTO owner_role FROM public.allegranza_profiles WHERE user_id=h.hold_owner AND active;
 UPDATE public.allegranza_houses SET status='disponible',hold_until=null,hold_owner=null,hold_price=null,hold_tier=null,updated_at=now() WHERE id=h.id;
 IF p_action='reserve' THEN
 IF owner_role<>'asesor' OR owner_role IS NULL THEN RAISE EXCEPTION 'Se requiere vendedor responsable'; END IF;
 PERFORM public.allegranza_create_reservation(h.id,h.hold_owner,'Conversión de separación');
 ELSIF p_action='sell' THEN
 PERFORM public.allegranza_change_status(h.id,'vendida',h.hold_price,'Conversión de separación');
 UPDATE public.allegranza_houses SET agent_id=h.hold_owner WHERE id=h.id AND owner_role='asesor';
 END IF;
 UPDATE allegranza_private.sale_requests SET state=CASE WHEN p_action='sell' THEN 'approved' ELSE 'closed' END WHERE house_id=h.id AND state='pending';
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(h.id,u,'resolver_separacion',p_action);
END $function$;

CREATE OR REPLACE FUNCTION public.allegranza_separate(p_house_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=auth.uid(); h public.allegranza_houses%rowtype; t smallint; p numeric;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles x JOIN auth.users au ON au.id=x.user_id WHERE x.user_id=u AND x.active AND x.role IN ('admin','asesor') AND au.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 PERFORM allegranza_private.expire_holds();
 SELECT * INTO h FROM public.allegranza_houses WHERE id=p_house_id FOR UPDATE;
 IF NOT FOUND OR NOT h.enabled OR h.delivered OR h.status NOT IN ('disponible','pendiente') THEN RAISE EXCEPTION 'Vivienda no disponible para separar'; END IF;
 IF allegranza_private.global_free_slots()<=0 THEN RAISE EXCEPTION 'Cupos agotados'; END IF;
 t:=allegranza_private.global_tier(); SELECT price_cop INTO p FROM public.allegranza_prices WHERE list_no=t AND area_m2=h.area_m2;
 UPDATE public.allegranza_houses SET status='separada',hold_until=now()+interval '48 hours',hold_owner=u,hold_price=p,hold_tier=t,updated_at=now() WHERE id=h.id RETURNING * INTO h;
 INSERT INTO allegranza_private.commercial_mail(kind,house_id,actor,payload) VALUES('separacion',h.id,u,jsonb_build_object('expires_at',h.hold_until,'price',p));
 INSERT INTO public.allegranza_audit(house_id,actor,event,old_status,new_status,note) VALUES(h.id,u,'separacion','disponible','separada','48 horas');
 RETURN jsonb_build_object('id',h.id,'hold_until',h.hold_until);
END $function$;
COMMIT;