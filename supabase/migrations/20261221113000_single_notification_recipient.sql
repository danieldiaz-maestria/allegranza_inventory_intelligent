-- Restrict all application account notifications to the designated verified administrator.
create or replace function allegranza_private.queue_account_mail() returns trigger
language plpgsql security definer set search_path='' as $$
declare was_verified boolean := false; was_seller boolean := false; info jsonb; event_kind text; target uuid;
begin
 if tg_op='UPDATE' then
  was_verified := coalesce(old.email_verified,false);
  was_seller := old.role='asesor' and old.active and old.email_verified;
 end if;
 if new.email_verified and not was_verified and new.role='consulta' and not new.active then
  event_kind := 'seller_pending';
 elsif new.email_verified and new.role='asesor' and new.active and not was_seller then
  event_kind := 'seller_approved';
 else return new;
 end if;
 select user_id into target from public.allegranza_profiles
 where lower(email)='danieldiaz@unicauca.edu.co' and role='admin' and active and email_verified
 order by user_id limit 1;
 if target is null then return new; end if;
 info := jsonb_build_object('name',new.display_name,'email',new.email,'whatsapp',new.whatsapp,
  'referral',new.referral_name,'registered_at',new.created_at);
 insert into allegranza_private.account_mail(kind,seller_id,recipient_id,recipient_email,payload)
 values(event_kind,new.user_id,target,'danieldiaz@unicauca.edu.co',info)
 on conflict(kind,seller_id,recipient_id) do nothing;
 return new;
end $$;

-- Transfer any pending legacy notifications to the designated address without duplicating events.
insert into allegranza_private.account_mail(kind,seller_id,recipient_id,recipient_email,payload,created_at)
select distinct on (m.kind,m.seller_id) m.kind,m.seller_id,p.user_id,'danieldiaz@unicauca.edu.co',m.payload,m.created_at
from allegranza_private.account_mail m cross join public.allegranza_profiles p
where m.sent_at is null and lower(m.recipient_email)<>'danieldiaz@unicauca.edu.co'
 and lower(p.email)='danieldiaz@unicauca.edu.co' and p.role='admin' and p.active and p.email_verified
order by m.kind,m.seller_id,m.created_at
on conflict(kind,seller_id,recipient_id) do nothing;
update allegranza_private.account_mail set attempts=8,claim_token=null,last_error='Superseded by single-recipient policy'
where sent_at is null and lower(recipient_email)<>'danieldiaz@unicauca.edu.co';

-- Keep the previous RPC signature for compatibility; never claim any other address.
create or replace function public.allegranza_claim_account_mail(p_test_recipient text default null) returns jsonb
language sql security definer set search_path='' as $$
 with candidates as (
  select m.id from allegranza_private.account_mail m where m.sent_at is null
   and m.attempts<8 and m.next_attempt_at<=now()
   and lower(m.recipient_email)='danieldiaz@unicauca.edu.co'
   and (p_test_recipient is null or lower(m.recipient_email)=lower(p_test_recipient))
   and exists(select 1 from public.allegranza_profiles p
    where p.user_id=m.recipient_id and p.role='admin' and p.active and p.email_verified and lower(p.email)=lower(m.recipient_email))
   order by m.created_at,m.id limit 10 for update skip locked
 ), claimed as (
  update allegranza_private.account_mail m set attempts=m.attempts+1,
   next_attempt_at=now()+interval '5 minutes',claim_token=gen_random_uuid()
  from candidates c where m.id=c.id returning m.*
 )
 select coalesce(jsonb_agg(to_jsonb(claimed)),'[]'::jsonb) from claimed
$$;
