-- The quote provider allows 60 requests a minute for the whole app, and each ticker uses one. This
-- keeps one user from spending everyone's share. Only the market-data function can use it.
create table public.quote_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  symbols integer not null check (symbols > 0),
  requested_at timestamptz not null default clock_timestamp()
);
create index quote_requests_user_id_idx on public.quote_requests (user_id);

alter table public.quote_requests enable row level security;
revoke all on public.quote_requests from public, anon, authenticated;
grant select, insert, delete on public.quote_requests to service_role;

-- Returns how many of the wanted tickers may be requested now, and records them as used.
create function public.take_quote_allowance(for_user uuid, wanted integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  user_limit constant integer := 30;
  total_limit constant integer := 55;
  used_by_user integer;
  used_in_total integer;
  granted integer;
begin
  -- One caller at a time, so that simultaneous requests cannot both take the last share.
  perform pg_advisory_xact_lock(hashtext('public.quote_requests'));
  delete from public.quote_requests where requested_at <= clock_timestamp() - interval '1 minute';
  select coalesce(sum(symbols) filter (where user_id = for_user), 0), coalesce(sum(symbols), 0)
    into used_by_user, used_in_total
    from public.quote_requests;
  granted := greatest(0, least(wanted, user_limit - used_by_user, total_limit - used_in_total));
  if granted > 0 then
    insert into public.quote_requests (user_id, symbols) values (for_user, granted);
  end if;
  return granted;
end;
$$;
revoke all on function public.take_quote_allowance(uuid, integer) from public, anon, authenticated;
grant execute on function public.take_quote_allowance(uuid, integer) to service_role;
