create function tedx.delete_sale_phase(phase uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not tedx.is_admin() then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  if not exists (select 1 from tedx.sale_phases p where p.id = phase) then
    raise exception 'sale phase not found';
  end if;
  if exists (
    select 1 from tedx.registrations r
    where r.phase_id = phase and r.status = 'started'
      and r.hold_expires_at > now() - interval '1 hour'
  ) then
    raise exception 'someone may still be paying in this phase, force close it and try again in an hour';
  end if;

  update tedx.registrations r set phase_id = null where r.phase_id = phase;
  update tedx.ticket_types t
  set prices = t.prices - phase::text
  where t.prices ? phase::text;
  delete from tedx.sale_phases p where p.id = phase;
end
$$;
revoke all on function tedx.delete_sale_phase(uuid) from public, anon;
grant execute on function tedx.delete_sale_phase(uuid) to authenticated;
