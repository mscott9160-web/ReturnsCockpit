-- transaction_date has no time, and rows imported together share a created_at, so neither can
-- order transactions within a day. ledger_order records the order in which they were added.
alter table public.transactions add column ledger_order bigint;

update public.transactions
set ledger_order = numbered.position
from (
  select id, row_number() over (order by created_at, id) as position
  from public.transactions
) numbered
where transactions.id = numbered.id;

alter table public.transactions alter column ledger_order set not null;
alter table public.transactions alter column ledger_order add generated always as identity;
select setval(
  pg_get_serial_sequence('public.transactions', 'ledger_order'),
  (select coalesce(max(ledger_order), 0) + 1 from public.transactions),
  false
);
