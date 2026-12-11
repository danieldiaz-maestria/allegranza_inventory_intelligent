BEGIN;
ALTER TABLE public.allegranza_houses DROP CONSTRAINT allegranza_houses_status_check;
ALTER TABLE public.allegranza_houses ADD CONSTRAINT allegranza_houses_status_check CHECK(status IN ('pendiente','disponible','separada','reservada','vendida','bloqueada')), ADD COLUMN hold_until timestamptz, ADD COLUMN hold_owner uuid REFERENCES auth.users(id), ADD COLUMN hold_price numeric, ADD COLUMN hold_tier smallint, ADD CONSTRAINT allegranza_hold_valid CHECK((status='separada' AND hold_until IS NOT NULL AND hold_owner IS NOT NULL AND hold_price>0 AND hold_tier BETWEEN 0 AND 6) OR (status<>'separada' AND hold_until IS NULL AND hold_owner IS NULL AND hold_price IS NULL AND hold_tier IS NULL));
CREATE TABLE allegranza_private.sale_requests(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,house_id text NOT NULL REFERENCES public.allegranza_houses(id),actor uuid NOT NULL REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','closed')));
CREATE UNIQUE INDEX sale_request_one_pending ON allegranza_private.sale_requests(house_id) WHERE state='pending';
CREATE TABLE allegranza_private.commercial_mail(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kind text NOT NULL,house_id text NOT NULL,actor uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),payload jsonb NOT NULL,sent_at timestamptz,attempts integer NOT NULL DEFAULT 0);
ALTER TABLE allegranza_private.sale_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE allegranza_private.commercial_mail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON allegranza_private.sale_requests,allegranza_private.commercial_mail FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION allegranza_private.expire_holds() RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE n integer; BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 WITH expired AS (UPDATE public.allegranza_houses SET status='disponible',hold_until=null,hold_owner=null,hold_price=null,hold_tier=null,updated_at=now() WHERE status='separada' AND hold_until<=now() RETURNING id)
 UPDATE allegranza_private.sale_requests SET state='closed' WHERE state='pending' AND house_id IN (SELECT id FROM expired);
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $$;
CREATE OR REPLACE FUNCTION allegranza_private.global_free_slots() RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$ SELECT greatest(0,coalesce((ARRAY[17,33,48,63,78,94,111])[allegranza_private.global_tier()+1],111)-allegranza_private.global_sold()-(SELECT count(DISTINCT house_id)::integer FROM public.allegranza_reservations WHERE status='activa')-(SELECT count(*)::integer FROM public.allegranza_houses WHERE status='separada' AND hold_until>now())) $$;
CREATE OR REPLACE FUNCTION public.allegranza_separate(p_house_id text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); h public.allegranza_houses%rowtype; t smallint; p numeric;
BEGIN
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
END $$;
CREATE OR REPLACE FUNCTION public.allegranza_extend_hold(p_house_id text) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d timestamptz; BEGIN
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();
 UPDATE public.allegranza_houses SET hold_until=hold_until+interval '48 hours',updated_at=now() WHERE id=p_house_id AND status='separada' RETURNING hold_until INTO d;
 IF NOT FOUND THEN RAISE EXCEPTION 'Separación no vigente'; END IF;
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(p_house_id,auth.uid(),'extension_separacion','48 horas adicionales'); RETURN d; END $$;
CREATE OR REPLACE FUNCTION public.allegranza_request_sale(p_house_id text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); h public.allegranza_houses%rowtype; n bigint; BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles x JOIN auth.users au ON au.id=x.user_id WHERE x.user_id=u AND x.active AND x.role='asesor' AND au.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Solo vendedores autorizados'; END IF;
 PERFORM allegranza_private.expire_holds();
 SELECT * INTO h FROM public.allegranza_houses WHERE id=p_house_id FOR UPDATE;
 IF NOT FOUND OR NOT h.enabled OR h.delivered OR h.status NOT IN ('disponible','pendiente','separada','reservada') OR (h.status='separada' AND h.hold_owner<>u) OR (h.status='reservada' AND NOT EXISTS(SELECT 1 FROM public.allegranza_reservations WHERE house_id=h.id AND status='activa' AND advisor_id=u)) THEN RAISE EXCEPTION 'Vivienda no elegible'; END IF;
 INSERT INTO allegranza_private.sale_requests(house_id,actor) VALUES(h.id,u) RETURNING id INTO n;
 INSERT INTO allegranza_private.commercial_mail(kind,house_id,actor,payload) VALUES('solicitud_venta',h.id,u,jsonb_build_object('request_id',n));
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(h.id,u,'solicitud_venta','Pendiente de administración'); RETURN n; END $$;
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
 if p_new_status='reservada' then raise exception 'Utiliza el registro de reservas (máximo 3)';end if;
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
 if v_count>=3 then raise exception 'Ya existen tres reservas activas para esta vivienda'; end if;
 if v_house.status='separada' THEN RAISE EXCEPTION 'Utiliza la operación de confirmar separación'; END IF;
 if v_count>0 THEN RAISE EXCEPTION 'Ya existe una reserva'; END IF;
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
CREATE OR REPLACE FUNCTION public.allegranza_sell_reservation(p_reservation_id bigint, p_sale_price numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS allegranza_houses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=(select auth.uid());v_role text;v_house_id text;v_res public.allegranza_reservations%rowtype;
 v_house public.allegranza_houses%rowtype;v_price numeric;v_next smallint;v_others integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();

 select role into v_role from public.allegranza_profiles where user_id=v_user and active;
 if v_role not in ('admin','asesor') or v_role is null then raise exception 'No autorizado';end if;
 select house_id into v_house_id from public.allegranza_reservations where id=p_reservation_id;
 if v_house_id is null then raise exception 'Reserva inexistente';end if;
 select * into v_house from public.allegranza_houses where id=v_house_id for update;
 select * into v_res from public.allegranza_reservations where id=p_reservation_id for update;
 if v_res.status<>'activa' then raise exception 'La reserva no está activa';end if;
 if v_role='asesor' and v_res.advisor_id<>v_user then raise exception 'No puedes vender la reserva de otro asesor';end if;
 if not v_house.enabled or v_house.status not in ('reservada','disponible') then raise exception 'La vivienda no está disponible para completar la venta';end if;
 if v_house.delivered then raise exception 'Vivienda no comercializable';end if;
 v_price:=v_res.locked_price_cop;
 if p_sale_price is not null and p_sale_price<>v_price then raise exception 'El precio debe coincidir con el de la reserva';end if;
 if v_price is null or v_price<=0 then raise exception 'Precio de venta inválido';end if;
 update public.allegranza_reservations set status='convertida',closed_at=now(),closed_by=v_user,
 close_note=left(coalesce(p_note,''),500) where id=p_reservation_id;
 update public.allegranza_reservations set status='cancelada_venta',closed_at=now(),closed_by=v_user,
 close_note='Se confirmó la venta mediante la reserva #'||p_reservation_id
 where house_id=v_house_id and status='activa';
 get diagnostics v_others=row_count;
 update public.allegranza_houses set status='vendida',agent_id=v_res.advisor_id,
 agreed_price_cop=v_price,list_no=v_res.price_list_no,sold_at=now(),reserved_at=null,status_set_by=v_user,
 status_changed_at=now(),updated_by=v_user,updated_at=now()
 where id=v_house_id returning * into v_house;
 insert into public.allegranza_audit(house_id,actor,event,old_status,new_status,note)
 values(v_house_id,v_user,'venta_desde_reserva','reservada','vendida',
 'Reserva #'||p_reservation_id||' · vendedor '||v_res.advisor_id||
 ' · otras reservas cerradas: '||v_others||' · '||left(coalesce(p_note,''),300));
 perform allegranza_private.record_global_threshold(v_user);
 return v_house;
end;
$function$;
CREATE OR REPLACE FUNCTION public.allegranza_set_enabled(p_house_id text, p_enabled boolean, p_note text DEFAULT NULL::text)
 RETURNS allegranza_houses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_role text;
  v_after public.allegranza_houses%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);

  select role into v_role from public.allegranza_profiles where user_id=v_user and active;
  if coalesce(v_role,'')<>'admin' then raise exception 'Solo administración puede habilitar viviendas'; end if;
  if exists(select 1 from public.allegranza_houses where id=p_house_id and (delivered or status in ('vendida','reservada','separada'))) then raise exception 'No se puede modificar habilitación de vivienda entregada, reservada o vendida';end if;
  update public.allegranza_houses
  set enabled=p_enabled,status=case when p_enabled then 'disponible' else 'pendiente' end,updated_at=now(),updated_by=v_user
  where id=p_house_id returning * into v_after;
  if not found then raise exception 'Vivienda inexistente'; end if;
  insert into public.allegranza_audit(house_id,actor,event,note)
  values(p_house_id,v_user,case when p_enabled then 'habilitacion_manual' else 'cierre_manual' end,left(coalesce(p_note,''),500));
  return v_after;
end;
$function$;
CREATE OR REPLACE FUNCTION public.allegranza_set_typology(p_house_id text, p_area_m2 numeric)
 RETURNS allegranza_houses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE h public.allegranza_houses%rowtype; u uuid:=auth.uid();
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=u AND active AND role='admin') THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF p_area_m2 IS NULL OR p_area_m2 NOT IN (104.5,108) THEN RAISE EXCEPTION 'Tipología inválida'; END IF;
 UPDATE public.allegranza_houses SET area_m2=p_area_m2,updated_at=now(),updated_by=u WHERE id=p_house_id AND status NOT IN ('vendida','reservada','separada') AND NOT delivered RETURNING * INTO h;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vivienda no editable'; END IF;
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(h.id,u,'tipologia_editada',p_area_m2::text);
 RETURN h;
END $function$;
CREATE OR REPLACE FUNCTION public.allegranza_release_reservation(p_reservation_id bigint, p_note text DEFAULT NULL::text)
 RETURNS allegranza_reservations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=(select auth.uid());v_role text;v_house_id text;
 v_house public.allegranza_houses%rowtype;
 v_res public.allegranza_reservations%rowtype;v_next_agent uuid;v_count integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM allegranza_private.expire_holds();

 select role into v_role from public.allegranza_profiles where user_id=v_user and active;
 if v_role not in ('admin','asesor') or v_role is null then raise exception 'No autorizado'; end if;
 select house_id into v_house_id from public.allegranza_reservations where id=p_reservation_id;
 if v_house_id is null then raise exception 'Reserva inexistente'; end if;
 select * into v_house from public.allegranza_houses where id=v_house_id for update;
 select * into v_res from public.allegranza_reservations where id=p_reservation_id for update;
 if v_res.status<>'activa' then raise exception 'La reserva ya fue cerrada';end if;
 if v_role='asesor' and v_res.advisor_id<>v_user then
   raise exception 'Solo puedes liberar tus reservas';end if;
 update public.allegranza_reservations
   set status='liberada',closed_at=now(),closed_by=v_user,close_note=left(coalesce(p_note,''),500)
   where id=p_reservation_id returning * into v_res;
 select count(*) into v_count from public.allegranza_reservations where house_id=v_house_id and status='activa';
 select advisor_id into v_next_agent from public.allegranza_reservations
 where house_id=v_house_id and status='activa' order by created_at desc,id desc limit 1;
 update public.allegranza_houses
 set status=case when v_count>0 then 'reservada' else 'disponible' end,
     agent_id=v_next_agent,
     reserved_at=case when v_count>0 then reserved_at else null end,
     status_set_by=v_user,status_changed_at=now(),updated_by=v_user,updated_at=now()
 where id=v_house_id;
 insert into public.allegranza_audit(house_id,actor,event,old_status,new_status,note)
 values(v_house_id,v_user,'reserva_liberada','reservada',
   case when v_count>0 then 'reservada' else 'disponible' end,
   'Reserva #'||p_reservation_id||' · restantes '||v_count||' · '||left(coalesce(p_note,''),350));
 return v_res;
end;
$function$;
CREATE OR REPLACE FUNCTION public.allegranza_public_snapshot()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
    'id',h.id,'block',h.block,'unit_no',h.unit_no,'stage',h.stage,'area_m2',h.area_m2,'delivered',h.delivered,
    'hold_until',case when h.status='separada' then h.hold_until else null end,'status',case
      when h.status='separada' and h.hold_until>now() then 'separada' when h.status in ('reservada','vendida','bloqueada') then h.status
      when h.enabled then 'disponible'
      else 'no_habilitada'
    end
 ) order by h.id),'[]'::jsonb)
 from public.allegranza_houses h;
$function$;
CREATE OR REPLACE FUNCTION public.allegranza_advisor_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=(select auth.uid());v_result jsonb;
begin
 if not exists(select 1 from public.allegranza_profiles p join auth.users u on u.id=p.user_id
 where p.user_id=v_user and p.active=true and p.role='asesor' and u.email_confirmed_at is not null)
 then raise exception 'Solo asesores activos verificados';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',h.id,'block',h.block,'unit_no',h.unit_no,'stage',h.stage,
 'area_m2',h.area_m2,
 'additional',h.additional,'delivered',h.delivered,'enabled',h.enabled,'status',case when h.status='separada' and h.hold_until<=now() then 'disponible' else h.status end,'hold_until',case when h.status='separada' and h.hold_until>now() then h.hold_until else null end,'my_hold',coalesce(h.hold_owner=v_user and h.hold_until>now(),false),'sale_requested',exists(select 1 from allegranza_private.sale_requests sr where sr.house_id=h.id and sr.state='pending' and sr.actor=v_user),
 'agent_id',case when h.status='vendida' and h.agent_id=v_user then v_user
           when exists(select 1 from public.allegranza_reservations r where r.house_id=h.id
              and r.advisor_id=v_user and r.status='activa') then v_user else null end,
 'reservation_count',(select count(*) from public.allegranza_reservations r
                   where r.house_id=h.id and r.status='activa'),
 'my_reservation_id',(select r.id from public.allegranza_reservations r
                   where r.house_id=h.id and r.status='activa' and r.advisor_id=v_user limit 1),
 'status_changed_at',case when h.agent_id=v_user then h.status_changed_at else null end,
 'price_cop',case when h.enabled and not h.delivered then case when h.status='separada' and h.hold_until>now() then h.hold_price when h.status='vendida' then case when h.agent_id=v_user then h.agreed_price_cop else null end when h.status='reservada' then coalesce((select r.locked_price_cop from public.allegranza_reservations r where r.house_id=h.id and r.status='activa' and r.advisor_id=v_user limit 1),p.price_cop) else p.price_cop end else null end,
 'agreed_price_cop',case when h.enabled and h.status='vendida' and h.agent_id=v_user
         then h.agreed_price_cop else null end
 ) order by h.id),'[]'::jsonb) into v_result
 from public.allegranza_houses h
 left join public.allegranza_prices p on p.list_no=allegranza_private.global_tier() and p.area_m2=h.area_m2;
 return v_result;
end;
$function$;
CREATE OR REPLACE FUNCTION public.allegranza_resolve_hold(p_house_id text,p_action text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h public.allegranza_houses%rowtype; u uuid:=auth.uid(); owner_role text;
BEGIN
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
END $$;
CREATE OR REPLACE FUNCTION public.allegranza_pending_sales() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF; RETURN (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at),'[]'::jsonb) FROM allegranza_private.sale_requests s WHERE state='pending'); END $$;
CREATE OR REPLACE FUNCTION public.allegranza_review_sale(p_request_id bigint,p_approve boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s allegranza_private.sale_requests%rowtype; h public.allegranza_houses%rowtype; rid bigint;
BEGIN IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF; PERFORM allegranza_private.expire_holds();
 SELECT * INTO s FROM allegranza_private.sale_requests WHERE id=p_request_id AND state='pending' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Solicitud no vigente'; END IF;
 IF p_approve THEN
 SELECT * INTO h FROM public.allegranza_houses WHERE id=s.house_id FOR UPDATE;
 IF h.status='separada' THEN IF h.hold_owner<>s.actor THEN RAISE EXCEPTION 'Separación de otro vendedor'; END IF; PERFORM public.allegranza_resolve_hold(h.id,'sell');
 ELSIF h.status='reservada' THEN SELECT id INTO rid FROM public.allegranza_reservations WHERE house_id=h.id AND advisor_id=s.actor AND status='activa' LIMIT 1; IF rid IS NULL THEN RAISE EXCEPTION 'Reserva no vigente'; END IF; PERFORM public.allegranza_sell_reservation(rid,NULL,'Solicitud aprobada');
 ELSE PERFORM public.allegranza_change_status(h.id,'vendida',NULL,'Solicitud aprobada'); UPDATE public.allegranza_houses SET agent_id=s.actor WHERE id=h.id; END IF;
 END IF;
 UPDATE allegranza_private.sale_requests SET state=CASE WHEN p_approve THEN 'approved' ELSE 'closed' END WHERE id=s.id;
END $$;
REVOKE ALL ON FUNCTION allegranza_private.expire_holds() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.allegranza_separate(text),public.allegranza_extend_hold(text),public.allegranza_request_sale(text),public.allegranza_resolve_hold(text,text),public.allegranza_pending_sales(),public.allegranza_review_sale(bigint,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_separate(text),public.allegranza_extend_hold(text),public.allegranza_request_sale(text),public.allegranza_resolve_hold(text,text),public.allegranza_pending_sales(),public.allegranza_review_sale(bigint,boolean) TO authenticated;
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('allegranza-expire-holds','* * * * *','SELECT allegranza_private.expire_holds()');

ALTER TABLE allegranza_private.commercial_mail ADD COLUMN claimed_until timestamptz;
CREATE OR REPLACE FUNCTION public.allegranza_claim_mail() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $mail$
DECLARE result jsonb; BEGIN
 WITH candidate AS (SELECT id FROM allegranza_private.commercial_mail WHERE sent_at IS NULL AND (claimed_until IS NULL OR claimed_until<=now()) AND attempts<10 ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED),
 claimed AS (UPDATE allegranza_private.commercial_mail m SET claimed_until=now()+interval '5 minutes',attempts=attempts+1 FROM candidate c WHERE m.id=c.id RETURNING m.*)
 SELECT coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('actor_name',coalesce(p.display_name,p.email,'Usuario'))),'[]'::jsonb) INTO result FROM claimed c LEFT JOIN public.allegranza_profiles p ON p.user_id=c.actor;
 RETURN result; END $mail$;
CREATE OR REPLACE FUNCTION public.allegranza_finish_mail(p_id bigint,p_sent boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $mail$ UPDATE allegranza_private.commercial_mail SET sent_at=CASE WHEN p_sent THEN now() ELSE sent_at END,claimed_until=CASE WHEN p_sent THEN NULL ELSE now()+interval '5 minutes' END WHERE id=p_id AND sent_at IS NULL $mail$;
REVOKE ALL ON FUNCTION public.allegranza_claim_mail(),public.allegranza_finish_mail(bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.allegranza_claim_mail(),public.allegranza_finish_mail(bigint,boolean) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
