create function tedx.sales_closed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    bool_or(p.force_closed or p.opens_at <= now())
      and not bool_or(
        not p.force_closed and p.opens_at <= now() and p.closes_at > now()
      ),
    false
  )
  from tedx.sale_phases p
$$;
revoke all on function tedx.sales_closed() from public;
grant execute on function tedx.sales_closed() to anon, authenticated;
