drop policy sale_phases_public_read on tedx.sale_phases;
create policy sale_phases_public_read on tedx.sale_phases
  for select to anon, authenticated
  using (not force_closed or tedx.is_staff());
