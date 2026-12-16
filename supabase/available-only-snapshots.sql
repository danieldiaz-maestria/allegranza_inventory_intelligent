BEGIN;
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
 from public.allegranza_houses h WHERE h.enabled AND NOT h.delivered AND (h.status IN ('disponible','pendiente') OR (h.status='separada' AND h.hold_until<=now())) AND NOT EXISTS(SELECT 1 FROM public.allegranza_reservations r WHERE r.house_id=h.id AND r.status='activa');
$function$
;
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
 left join public.allegranza_prices p on p.list_no=allegranza_private.global_tier() and p.area_m2=h.area_m2 WHERE h.enabled AND NOT h.delivered AND (h.status IN ('disponible','pendiente') OR (h.status='separada' AND h.hold_until<=now())) AND NOT EXISTS(SELECT 1 FROM public.allegranza_reservations r WHERE r.house_id=h.id AND r.status='activa');
 return v_result;
end;
$function$
;
COMMIT;