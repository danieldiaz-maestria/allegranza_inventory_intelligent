-- Durable account notifications. Do not expose the queue through the Data API.
create table allegranza_private.account_mail (
 id uuid primary key default gen_random_uuid(),
 kind text not null check (kind in ('seller_pending','seller_approved')),
 seller_id uuid not null,
 recipient_id uuid not null,
 recipient_email text not null,
 payload jsonb not null,
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 claim_token uuid,
 last_error text,
 unique(kind,seller_id,recipient_id)
);
alter table allegranza_private.account_mail enable row level security;
revoke all on allegranza_private.account_mail from public,anon,authenticated;

create function allegranza_private.queue_account_mail() returns trigger
language plpgsql security definer set search_path='' as $$
declare was_verified boolean := false; was_seller boolean := false; info jsonb;
begin
 if tg_op='UPDATE' then
  was_verified := coalesce(old.email_verified,false);
  was_seller := old.role='asesor' and old.active and old.email_verified;
 end if;
 info := jsonb_build_object('name',new.display_name,'email',new.email,'whatsapp',new.whatsapp,
   'referral',new.referral_name,'registered_at',new.created_at);
 if new.email_verified and not was_verified and new.role='consulta' and not new.active then
  insert into allegranza_private.account_mail(kind,seller_id,recipient_id,recipient_email,payload)
  select 'seller_pending',new.user_id,p.user_id,p.email,info
  from public.allegranza_profiles p
  where p.role='admin' and p.active and p.email_verified and nullif(trim(p.email),'') is not null
  on conflict(kind,seller_id,recipient_id) do nothing;
 end if;
 if new.email_verified and new.role='asesor' and new.active and not was_seller
    and nullif(trim(new.email),'') is not null then
  insert into allegranza_private.account_mail(kind,seller_id,recipient_id,recipient_email,payload)
  values ('seller_approved',new.user_id,new.user_id,new.email,info)
  on conflict(kind,seller_id,recipient_id) do nothing;
 end if;
 return new;
end $$;
revoke all on function allegranza_private.queue_account_mail() from public,anon,authenticated;
create trigger allegranza_account_mail after insert or update of email_verified,role,active
on public.allegranza_profiles for each row execute function allegranza_private.queue_account_mail();

-- Internal credential, generated locally in Postgres and never embedded in source.
do $$ begin
 if not exists(select 1 from vault.secrets where name='allegranza_account_mail_worker') then
  perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,'allegranza_account_mail_worker');
 end if;
end $$;

create function public.allegranza_account_worker_auth(p_token text) returns boolean
language sql security definer set search_path='' as $$
 select coalesce(p_token <> '' and exists(select 1 from vault.decrypted_secrets where name='allegranza_account_mail_worker' and decrypted_secret=p_token),false)
$$;
revoke all on function public.allegranza_account_worker_auth(text) from public,anon,authenticated;
grant execute on function public.allegranza_account_worker_auth(text) to service_role;

create function public.allegranza_claim_account_mail(p_test_recipient text default null) returns jsonb
language sql security definer set search_path='' as $$
 with candidates as (
  select m.id from allegranza_private.account_mail m where m.sent_at is null
   and m.attempts<8 and m.next_attempt_at<=now()
   and (p_test_recipient is null or lower(m.recipient_email)=lower(p_test_recipient))
   and (m.kind='seller_approved' or exists(select 1 from public.allegranza_profiles p
    where p.user_id=m.recipient_id and p.role='admin' and p.active and p.email_verified and lower(p.email)=lower(m.recipient_email)))
   order by m.created_at,m.id limit 10 for update skip locked
 ), claimed as (
  update allegranza_private.account_mail m set attempts=m.attempts+1,
   next_attempt_at=now()+interval '5 minutes',claim_token=gen_random_uuid()
  from candidates c where m.id=c.id returning m.*
 )
 select coalesce(jsonb_agg(to_jsonb(claimed)),'[]'::jsonb) from claimed
$$;
revoke all on function public.allegranza_claim_account_mail(text) from public,anon,authenticated;
grant execute on function public.allegranza_claim_account_mail(text) to service_role;

create function public.allegranza_finish_account_mail(p_id uuid,p_claim_token uuid,p_sent boolean,p_error text default null) returns void
language sql security definer set search_path='' as $$
 update allegranza_private.account_mail set
  sent_at=case when p_sent then now() else null end,
  next_attempt_at=case when p_sent then now() else now()+interval '5 minutes' * least(attempts,6) end,
  last_error=case when p_sent then null else left(p_error,200) end,
  claim_token=null
 where id=p_id and claim_token=p_claim_token and sent_at is null
$$;
revoke all on function public.allegranza_finish_account_mail(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.allegranza_finish_account_mail(uuid,uuid,boolean,text) to service_role;

-- Run only while work is queued. No browser session or admin login is necessary.
select cron.schedule('allegranza-account-mail','*/2 * * * *',$job$
 select net.http_post(
  url:='https://kbnxwuznzjeaeocinfeb.supabase.co/functions/v1/allegranza-account-notifications',
  headers:=jsonb_build_object('Content-Type','application/json','x-account-worker',
   (select decrypted_secret from vault.decrypted_secrets where name='allegranza_account_mail_worker')),
  body:='{}'::jsonb,timeout_milliseconds:=30000)
 where exists(select 1 from allegranza_private.account_mail
  where sent_at is null and attempts<8 and next_attempt_at<=now())
$job$);
