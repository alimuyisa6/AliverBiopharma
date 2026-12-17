do $career_hub_indexes$
declare
  fk record;
  index_name text;
  column_list text;
begin
  for fk in
    select c.conrelid, c.conname, c.conkey
    from pg_constraint c
    where c.contype = 'f'
      and c.connamespace = 'public'::regnamespace
      and c.conrelid::regclass::text like 'career_hub_%'
      and not exists (
        select 1
        from pg_index i
        where i.indrelid = c.conrelid
          and i.indisvalid
          and i.indisready
          and (
            select array_agg(i.indkey[x]::int order by x)
            from generate_series(0, cardinality(c.conkey) - 1) x
          ) = c.conkey::int[]
      )
  loop
    select string_agg(format('%I', a.attname), ', ' order by k.ord)
      into column_list
    from unnest(fk.conkey) with ordinality k(attnum, ord)
    join pg_attribute a
      on a.attrelid = fk.conrelid
     and a.attnum = k.attnum;

    index_name := left(
      'idx_ch_' || replace(fk.conrelid::regclass::text, 'career_hub_', '') ||
      '_' || substr(md5(fk.conname), 1, 10),
      63
    );

    execute format(
      'create index if not exists %I on %s (%s)',
      index_name,
      fk.conrelid::regclass,
      column_list
    );
  end loop;
end
$career_hub_indexes$;