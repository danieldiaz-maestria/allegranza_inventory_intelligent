BEGIN;
ALTER TABLE public.allegranza_profiles ADD COLUMN whatsapp text, ADD COLUMN referral_name text;
CREATE OR REPLACE FUNCTION allegranza_private.on_auth_signup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 insert into public.allegranza_profiles(user_id,role,active,email,display_name,email_verified,whatsapp,referral_name)
 values(new.id,'consulta',false,lower(new.email),
   coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'),100),''),split_part(new.email,'@',1)),
   (new.email_confirmed_at is not null),nullif(left(trim(new.raw_user_meta_data->>'whatsapp'),30),''),nullif(left(trim(new.raw_user_meta_data->>'referral_name'),100),''))
 on conflict(user_id) do update set
   email=excluded.email,
   display_name=coalesce(nullif(public.allegranza_profiles.display_name,''),excluded.display_name),
   email_verified=excluded.email_verified;
 return new;
end;
$function$
;
DROP FUNCTION public.allegranza_separate(text);
CREATE OR REPLACE FUNCTION public.allegranza_separate(p_house_id text, p_comment text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=auth.uid(); h public.allegranza_houses%rowtype; t smallint; p numeric;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(731245,1);
 IF NOT EXISTS(SELECT 1 FROM public.allegranza_profiles x JOIN auth.users au ON au.id=x.user_id WHERE x.user_id=u AND x.active AND x.role IN ('admin','asesor') AND au.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF EXISTS(SELECT 1 FROM public.allegranza_profiles WHERE user_id=u AND role='asesor') AND (p_comment IS NULL OR length(btrim(p_comment))=0) THEN RAISE EXCEPTION 'El comentario de separación es obligatorio'; END IF;
 IF length(coalesce(p_comment,''))>1000 THEN RAISE EXCEPTION 'Comentario demasiado largo'; END IF;
 PERFORM allegranza_private.expire_holds();
 SELECT * INTO h FROM public.allegranza_houses WHERE id=p_house_id FOR UPDATE;
 IF NOT FOUND OR NOT h.enabled OR h.delivered OR h.status NOT IN ('disponible','pendiente') THEN RAISE EXCEPTION 'Vivienda no disponible para separar'; END IF;
 IF allegranza_private.global_free_slots()<=0 THEN RAISE EXCEPTION 'Cupos agotados'; END IF;
 t:=allegranza_private.global_tier(); SELECT price_cop INTO p FROM public.allegranza_prices WHERE list_no=t AND area_m2=h.area_m2;
 UPDATE public.allegranza_houses SET status='separada',hold_until=now()+interval '48 hours',hold_owner=u,hold_price=p,hold_tier=t,updated_at=now() WHERE id=h.id RETURNING * INTO h;
 INSERT INTO allegranza_private.commercial_mail(kind,house_id,actor,payload) VALUES('separacion',h.id,u,jsonb_build_object('expires_at',h.hold_until,'price',p,'comment',nullif(btrim(p_comment),'')));
 INSERT INTO public.allegranza_audit(house_id,actor,event,old_status,new_status,note) VALUES(h.id,u,'separacion','disponible','separada',coalesce(nullif(btrim(p_comment),''),'48 horas'));
 RETURN jsonb_build_object('id',h.id,'hold_until',h.hold_until);
END $function$
;
REVOKE ALL ON FUNCTION public.allegranza_separate(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_separate(text,text) TO authenticated;
CREATE FUNCTION public.allegranza_hold_comments() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NOT allegranza_private.is_admin() THEN RAISE EXCEPTION 'Solo administración'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(h.id, m.payload->>'comment') FROM public.allegranza_houses h CROSS JOIN LATERAL (SELECT payload FROM allegranza_private.commercial_mail WHERE house_id=h.id AND kind='separacion' AND actor=h.hold_owner ORDER BY id DESC LIMIT 1) m WHERE h.status='separada' AND h.hold_until>now()),'{}'::jsonb);
END $f$;
REVOKE ALL ON FUNCTION public.allegranza_hold_comments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allegranza_hold_comments() TO authenticated;
COMMIT;