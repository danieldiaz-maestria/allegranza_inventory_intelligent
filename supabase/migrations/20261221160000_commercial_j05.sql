-- Add J05 as a commercial corner unit and correct the former J04 corner to a medianera.
-- Keep all existing sales, reservations, holds, list prices and prior quotas unchanged.
do $$
begin
 perform pg_catalog.pg_advisory_xact_lock(731245,1);
 if exists(select 1 from public.allegranza_houses where id='J05') then
  raise exception 'J05 already exists; review before applying';
 end if;
 if not exists(select 1 from public.allegranza_houses where id='J04' and area_m2=108 and not delivered and status in ('disponible','pendiente')) 
    or exists(select 1 from public.allegranza_reservations where house_id='J04' and status='activa')
    or exists(select 1 from allegranza_private.sale_requests where house_id='J04' and state='pending') then
  raise exception 'J04 cannot be modified without reviewing its commercial operation';
 end if;
 update public.allegranza_houses set area_m2=104.5,updated_at=now() where id='J04';
 insert into public.allegranza_houses(id,block,unit_no,stage,area_m2,enabled,status,delivered,additional,plan_marked)
 values('J05','J',5,1,108,false,'pendiente',false,false,false);
 insert into public.allegranza_audit(house_id,event,note) values
 ('J04','tipologia_editada','Corrección de implantación: esquinera 108 m² a medianera 104,5 m²'),
 ('J05','vivienda_incorporada','Nueva esquinera 108 m², etapa 1, pendiente de habilitación');
end $$;

create or replace function allegranza_private.global_tier()
returns smallint language sql stable set search_path='' as $$
 select case when n<17 then 0 when n<33 then 1 when n<48 then 2 when n<63 then 3 when n<78 then 4 when n<94 then 5 when n<112 then 6 else null end::smallint
 from (select allegranza_private.global_sold() n) s
$$;
create or replace function allegranza_private.global_free_slots()
returns integer language sql stable set search_path='' as $$
 select greatest(0,coalesce((array[17,33,48,63,78,94,112])[allegranza_private.global_tier()+1],112)-allegranza_private.global_sold()
 -(select count(distinct house_id)::integer from public.allegranza_reservations where status='activa')
 -(select count(*)::integer from public.allegranza_houses where status='separada' and hold_until>now()))
$$;
