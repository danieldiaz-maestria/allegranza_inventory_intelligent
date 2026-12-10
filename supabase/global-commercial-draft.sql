-- DRAFT: validate on staging or in a rolled-back transaction before deployment.
-- Based on current production schema, Excel quotas and approved inventory.
BEGIN;
LOCK TABLE public.allegranza_houses, public.allegranza_reservations IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(select 1 from public.allegranza_houses where status in ('vendida','reservada')) OR EXISTS(select 1 from public.allegranza_reservations) THEN
  RAISE EXCEPTION 'Existing sales/reservations require historical migration; aborting';
 END IF;
END $$;
ALTER TABLE public.allegranza_houses DROP CONSTRAINT allegranza_houses_area_m2_check, DROP CONSTRAINT allegranza_houses_block_check, DROP CONSTRAINT allegranza_houses_id_check, DROP CONSTRAINT allegranza_houses_check;
ALTER TABLE public.allegranza_prices DROP CONSTRAINT allegranza_prices_area_m2_check;
ALTER TABLE public.allegranza_houses ALTER COLUMN area_m2 TYPE numeric(5,1), ADD COLUMN delivered boolean NOT NULL DEFAULT false;
ALTER TABLE public.allegranza_prices ALTER COLUMN area_m2 TYPE numeric(5,1);
ALTER TABLE public.allegranza_reservations ADD COLUMN locked_price_cop numeric, ADD COLUMN price_list_no smallint;
ALTER TABLE public.allegranza_houses ADD CHECK (block ~ '^[A-J]$'), ADD CHECK(id ~ '^[A-J][0-9]{2}$');
INSERT INTO public.allegranza_houses(id,block,unit_no,stage,area_m2,status,enabled)
SELECT 'J'||lpad(n::text,2,'0'),'J',n,1,104.5,'pendiente',false FROM generate_series(1,4)n;
-- Initial corner classification: regular 2x5 blocks (1,5,6,10); J ends; A ends and both sides of green break.
-- Plan check required before deployment; the administrator may edit each type.
UPDATE public.allegranza_houses SET
 stage=CASE WHEN block in ('J','I','H') OR (block='A' AND unit_no>=28) THEN 1 WHEN block in ('G','F') OR (block='A' AND unit_no>=20) THEN 2 WHEN block in ('E','D') OR (block='A' AND unit_no>=11) THEN 3 ELSE 4 END,
 area_m2=CASE WHEN (block='A' AND unit_no in (1,20,21,40)) OR (block='J' AND unit_no in (1,4)) OR (block not in ('A','J') AND unit_no in (1,5,6,10)) THEN 108 ELSE 104.5 END,
 delivered=id in ('I07','I08','I09','I10','F01','F02','F03','F04','D02','D03','D04','D08','D09'),
 list_no=null,additional=false,enabled=false;
UPDATE public.allegranza_houses SET status=CASE WHEN delivered THEN 'bloqueada' ELSE 'pendiente' END;
WITH eligible AS (SELECT id FROM public.allegranza_houses WHERE NOT delivered ORDER BY stage,block DESC,CASE WHEN block='A' THEN -unit_no ELSE unit_no END LIMIT 63)
UPDATE public.allegranza_houses h SET enabled=true,status='disponible' FROM eligible e WHERE h.id=e.id;
DELETE FROM public.allegranza_prices;
INSERT INTO public.allegranza_prices(list_no,area_m2,price_cop)
SELECT l,a,CASE WHEN a=108 THEN 459000000 ELSE 435000000 END+17000000*l FROM generate_series(0,6) l CROSS JOIN (VALUES (104.5::numeric),(108::numeric)) t(a);
ALTER TABLE public.allegranza_houses ADD CHECK(area_m2 IN (104.5,108)), ADD CHECK(NOT delivered OR (NOT enabled AND status='bloqueada'));
ALTER TABLE public.allegranza_prices ADD CHECK(area_m2 IN (104.5,108));
CREATE OR REPLACE FUNCTION allegranza_private.global_sold() RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$ SELECT count(*)::integer FROM public.allegranza_houses WHERE status='vendida' AND NOT delivered $$;
CREATE OR REPLACE FUNCTION allegranza_private.global_tier() RETURNS smallint LANGUAGE sql STABLE SET search_path='' AS $$ SELECT CASE WHEN n<17 THEN 0 WHEN n<33 THEN 1 WHEN n<48 THEN 2 WHEN n<63 THEN 3 WHEN n<78 THEN 4 WHEN n<94 THEN 5 WHEN n<111 THEN 6 ELSE NULL END::smallint FROM (SELECT allegranza_private.global_sold() n) s $$;
CREATE OR REPLACE FUNCTION allegranza_private.global_free_slots() RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$ SELECT greatest(0,coalesce((ARRAY[17,33,48,63,78,94,111])[allegranza_private.global_tier()+1],111)-allegranza_private.global_sold()-(SELECT count(DISTINCT house_id)::integer FROM public.allegranza_reservations WHERE status='activa')) $$;
CREATE OR REPLACE FUNCTION allegranza_private.record_global_threshold(p_actor uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$ DECLARE n integer:=allegranza_private.global_sold(); BEGIN IF n IN (17,33,48,63,78,94) THEN INSERT INTO public.allegranza_audit(actor,event,note) VALUES(p_actor,'cupo_comercial_agotado','Ventas confirmadas: '||n||'. Revisar ampliación del inventario.'); END IF; END $$;
REVOKE ALL ON FUNCTION allegranza_private.global_sold(),allegranza_private.global_tier(),allegranza_private.global_free_slots(),allegranza_private.record_global_threshold(uuid) FROM PUBLIC,anon,authenticated;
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
  if exists(select 1 from public.allegranza_houses where id=p_house_id and (delivered or status in ('vendida','reservada'))) then raise exception 'No se puede modificar habilitación de vivienda entregada, reservada o vendida';end if;
  update public.allegranza_houses
  set enabled=p_enabled,status=case when p_enabled then 'disponible' else 'pendiente' end,updated_at=now(),updated_by=v_user
  where id=p_house_id returning * into v_after;
  if not found then raise exception 'Vivienda inexistente'; end if;
  insert into public.allegranza_audit(house_id,actor,event,note)
  values(p_house_id,v_user,case when p_enabled then 'habilitacion_manual' else 'cierre_manual' end,left(coalesce(p_note,''),500));
  return v_after;
end;
$function$;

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

CREATE OR REPLACE FUNCTION public.allegranza_reassign_reservation(p_reservation_id bigint, p_advisor_id uuid, p_note text DEFAULT NULL::text)
 RETURNS allegranza_reservations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=(select auth.uid());v_house_id text;v_old_agent uuid;
 v_house public.allegranza_houses%rowtype;v_res public.allegranza_reservations%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);

 if not (select allegranza_private.is_admin()) then raise exception 'Solo administración puede reasignar';end if;
 if not exists(
  select 1 from public.allegranza_profiles p join auth.users u on u.id=p.user_id
  where p.user_id=p_advisor_id and p.role='asesor' and p.active and u.email_confirmed_at is not null
 ) then raise exception 'El nuevo asesor debe estar activo y verificado';end if;
 select house_id into v_house_id from public.allegranza_reservations where id=p_reservation_id;
 if v_house_id is null then raise exception 'Reserva inexistente';end if;
 select * into v_house from public.allegranza_houses where id=v_house_id for update;
 select * into v_res from public.allegranza_reservations where id=p_reservation_id for update;
 if v_res.status<>'activa' then raise exception 'Solo se reasignan reservas activas';end if;
 if exists(select 1 from public.allegranza_reservations where house_id=v_house_id
 and status='activa' and advisor_id=p_advisor_id and id<>p_reservation_id) then
 raise exception 'El nuevo asesor ya tiene una reserva activa sobre esta casa';end if;
 v_old_agent:=v_res.advisor_id;
 update public.allegranza_reservations set advisor_id=p_advisor_id
 where id=p_reservation_id returning * into v_res;
 update public.allegranza_houses set agent_id=(
  select advisor_id from public.allegranza_reservations
  where house_id=v_house_id and status='activa'
  order by created_at desc,id desc limit 1),
  updated_by=v_user,updated_at=now()
 where id=v_house_id;
 insert into public.allegranza_audit(house_id,actor,event,note)
 values(v_house_id,v_user,'reserva_reasignada',
 'Reserva #'||p_reservation_id||' · '||v_old_agent||' → '||p_advisor_id||' · '||left(coalesce(p_note,''),250));
 return v_res;
end;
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
 'additional',h.additional,'delivered',h.delivered,'enabled',h.enabled,'status',h.status,
 'agent_id',case when h.status='vendida' and h.agent_id=v_user then v_user
           when exists(select 1 from public.allegranza_reservations r where r.house_id=h.id
              and r.advisor_id=v_user and r.status='activa') then v_user else null end,
 'reservation_count',(select count(*) from public.allegranza_reservations r
                   where r.house_id=h.id and r.status='activa'),
 'my_reservation_id',(select r.id from public.allegranza_reservations r
                   where r.house_id=h.id and r.status='activa' and r.advisor_id=v_user limit 1),
 'status_changed_at',case when h.agent_id=v_user then h.status_changed_at else null end,
 'price_cop',case when h.enabled and not h.delivered then case when h.status='vendida' then case when h.agent_id=v_user then h.agreed_price_cop else null end when h.status='reservada' then coalesce((select r.locked_price_cop from public.allegranza_reservations r where r.house_id=h.id and r.status='activa' and r.advisor_id=v_user limit 1),p.price_cop) else p.price_cop end else null end,
 'agreed_price_cop',case when h.enabled and h.status='vendida' and h.agent_id=v_user
         then h.agreed_price_cop else null end
 ) order by h.id),'[]'::jsonb) into v_result
 from public.allegranza_houses h
 left join public.allegranza_prices p on p.list_no=allegranza_private.global_tier() and p.area_m2=h.area_m2;
 return v_result;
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
    'status',case
      when h.status in ('reservada','vendida','bloqueada') then h.status
      when h.enabled then 'disponible'
      else 'no_habilitada'
    end
 ) order by h.id),'[]'::jsonb)
 from public.allegranza_houses h;
$function$;

REVOKE EXECUTE ON FUNCTION public.allegranza_set_cohort_enabled(smallint,smallint,boolean,text) FROM PUBLIC,anon,authenticated;
-- Admin API: protected type change and atomic batch enablement.
CREATE OR REPLACE FUNCTION public.allegranza_set_typology(p_house_id text,p_area_m2 numeric) RETURNS public.allegranza_houses LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h public.allegranza_houses%rowtype; u uuid:=auth.uid();
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=u AND active AND role='admin') THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF p_area_m2 IS NULL OR p_area_m2 NOT IN (104.5,108) THEN RAISE EXCEPTION 'Tipología inválida'; END IF;
 UPDATE public.allegranza_houses SET area_m2=p_area_m2,updated_at=now(),updated_by=u WHERE id=p_house_id AND status NOT IN ('vendida','reservada') AND NOT delivered RETURNING * INTO h;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vivienda no editable'; END IF;
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) VALUES(h.id,u,'tipologia_editada',p_area_m2::text);
 RETURN h;
END $$;
CREATE OR REPLACE FUNCTION public.allegranza_enable_selection(p_ids text[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; u uuid:=auth.uid();
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=u AND active AND role='admin') THEN RAISE EXCEPTION 'Solo administración'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF p_ids IS NULL OR cardinality(p_ids)=0 THEN RAISE EXCEPTION 'Selección vacía'; END IF;
 WITH changed AS (UPDATE public.allegranza_houses SET enabled=true,status='disponible',updated_by=u,updated_at=now() WHERE id=ANY(p_ids) AND NOT enabled AND NOT delivered AND status='pendiente' RETURNING id)
 INSERT INTO public.allegranza_audit(house_id,actor,event,note) SELECT id,u,'habilitacion_manual','Selección administrativa' FROM changed;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>(SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN RAISE EXCEPTION 'Selección contiene vivienda no elegible'; END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.allegranza_set_typology(text,numeric),public.allegranza_enable_selection(text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_set_typology(text,numeric),public.allegranza_enable_selection(text[]) TO authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.allegranza_houses)<>124 OR (SELECT count(*) FROM public.allegranza_houses WHERE delivered)<>13 OR (SELECT count(*) FROM public.allegranza_houses WHERE enabled)<>63 OR (SELECT count(*) FROM public.allegranza_prices)<>14 THEN RAISE EXCEPTION 'Inventory validation failed';END IF;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
