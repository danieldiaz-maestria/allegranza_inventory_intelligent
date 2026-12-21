do $test$
declare u uuid:=gen_random_uuid(); a integer; n integer; job jsonb; token uuid;
begin
 begin
  select count(*) into a from public.allegranza_profiles where role='admin' and active and email_verified and lower(email)='danieldiaz@unicauca.edu.co';
  insert into auth.users(id,email,raw_user_meta_data,created_at,updated_at)
  values(u,'test-'||u||'@example.invalid','{"display_name":"Prueba registro","whatsapp":"3000000000","referral_name":"Prueba referido"}',now(),now());
  if exists(select 1 from allegranza_private.account_mail where seller_id=u) then raise exception 'Unverified account queued'; end if;
  update auth.users set email_confirmed_at=now() where id=u;
  select count(*) into n from allegranza_private.account_mail where seller_id=u and kind='seller_pending';
  if n<>a or a<>1 then raise exception 'Expected % admin emails, got %',a,n; end if;
  if exists(select 1 from allegranza_private.account_mail where seller_id=u and kind='seller_pending' and payload->>'whatsapp'<>'3000000000') then raise exception 'Missing metadata'; end if;
  update auth.users set email_confirmed_at=now() where id=u;
  if (select count(*) from allegranza_private.account_mail where seller_id=u)<>a then raise exception 'Duplicate notification'; end if;
  update public.allegranza_profiles set role='asesor',active=true where user_id=u;
  if (select count(*) from allegranza_private.account_mail where seller_id=u and kind='seller_approved')<>1 then raise exception 'Approval not queued'; end if;
  update public.allegranza_profiles set active=true where user_id=u;
  if (select count(*) from allegranza_private.account_mail where seller_id=u and kind='seller_approved')<>1 then raise exception 'Duplicate approval'; end if;
  if exists(select 1 from allegranza_private.account_mail where seller_id=u and recipient_email<>'danieldiaz@unicauca.edu.co') then raise exception 'Unexpected recipient'; end if;
  if public.allegranza_claim_account_mail('test-'||u||'@example.invalid')<>'[]'::jsonb then raise exception 'Unexpected claim'; end if;
  select j into job from jsonb_array_elements(public.allegranza_claim_account_mail('danieldiaz@unicauca.edu.co')) j where j->>'seller_id'=u::text and j->>'kind'='seller_approved';
  if job is null then raise exception 'Claim failed'; end if;
  perform public.allegranza_finish_account_mail((job->>'id')::uuid,(job->>'claim_token')::uuid,false,'simulated failure');
  if not exists(select 1 from allegranza_private.account_mail where id=(job->>'id')::uuid and sent_at is null and last_error='simulated failure' and next_attempt_at>now()) then raise exception 'Retry failed'; end if;
  if public.allegranza_account_worker_auth('incorrect') then raise exception 'Invalid token accepted'; end if;
  raise exception using errcode='ZX001',message='rollback test fixture';
 exception when sqlstate 'ZX001' then null;
 end;
end $test$;