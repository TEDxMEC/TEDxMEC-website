create or replace function tedx.release_seats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('tedx:seat-capacity', 0));
  update tedx.registrations r
  set hold_expires_at = now()
  where r.user_id = auth.uid() and r.status = 'started'
    and r.hold_expires_at > now();
end
$$;
revoke all on function tedx.release_seats() from public, anon;
grant execute on function tedx.release_seats() to authenticated;
