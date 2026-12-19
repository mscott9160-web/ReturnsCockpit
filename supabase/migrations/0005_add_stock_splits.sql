-- A split gives `shares` new shares for every `amount` old ones. Existing rows are not changed.
alter table public.transactions
  drop constraint transactions_type_check,
  add constraint transactions_type_check check (
    type in ('buy', 'sell', 'split', 'dividend', 'fee', 'deposit', 'withdrawal')
  ),
  add constraint transactions_split_check check (
    type <> 'split'
    or (symbol is not null and coalesce(shares, 0) > 0 and coalesce(amount, 0) > 0)
  );
