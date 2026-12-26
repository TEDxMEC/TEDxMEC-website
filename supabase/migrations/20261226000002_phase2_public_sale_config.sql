create or replace function tedx.public_sale_config()
returns table (
  event_name text,
  capacity integer,
  hold_minutes integer,
  upi_id text,
  payee_name text,
  payment_qr_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.event_name, s.capacity, s.hold_minutes, s.upi_id, s.payee_name, s.payment_qr_path
  from tedx.settings s
  where s.singleton
$$;

revoke all on function tedx.public_sale_config() from public;
grant execute on function tedx.public_sale_config() to anon, authenticated;
