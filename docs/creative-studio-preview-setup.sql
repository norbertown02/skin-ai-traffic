-- Setup for isolated preview only; do not execute automatically against production.
begin;
create table if not exists public.creative_studio_usage (
 account_id text not null, usage_day date not null, requests integer not null check(requests between 1 and 10),
 primary key(account_id,usage_day)
);
alter table public.creative_studio_usage enable row level security;
revoke all on public.creative_studio_usage from public, anon, authenticated;
grant select, insert, update on public.creative_studio_usage to service_role;
create or replace function public.creative_studio_reserve(p_account text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare reserved boolean;
begin
 insert into public.creative_studio_usage(account_id,usage_day,requests)
 values(p_account,(now() at time zone 'America/Sao_Paulo')::date,1)
 on conflict(account_id,usage_day) do update set requests=public.creative_studio_usage.requests+1
 where public.creative_studio_usage.requests<10
 returning true into reserved;
 return coalesce(reserved,false);
end;
$$;
revoke all on function public.creative_studio_reserve(text) from public, anon, authenticated;
grant execute on function public.creative_studio_reserve(text) to service_role;
commit;
