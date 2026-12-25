import { randomBytes } from "node:crypto"

/** Génère un script SQL de reprise à relire ; aucune connexion à une base. */
export function construireRestauration(contenu: Record<string, unknown>, options: { tables?: string[]; remplacer?: boolean } = {}) {
  const tables = Object.keys(contenu).filter(k => k.startsWith("public.")).map(k => k.slice(7))
    .filter(t => !options.tables || options.tables.includes(t))
  if (!tables.length || tables.some(t => !/^[a-z_][a-z0-9_]*$/.test(t) || !Array.isArray(contenu[`public.${t}`]))) throw new Error("Tables d’archive invalides")
  if (options.tables?.some(t => !tables.includes(t))) throw new Error("Table demandée absente de l’archive")
  const data = tables.map(t => JSON.stringify(contenu[`public.${t}`]))
  let tag: string
  do { tag = `j${randomBytes(12).toString("hex")}` } while (data.some(l => l.includes(`$${tag}$`)))
  const sql = ["begin;", "-- Triggers et contrôles FK suspendus uniquement pendant la réinsertion ; validation avant COMMIT.",
    "set local session_replication_role = replica;"]
  for (const [i, t] of tables.entries()) {
    if (options.remplacer) sql.push(`delete from public.${t};`)
    if (!(contenu[`public.${t}`] as unknown[]).length) continue
    sql.push(`do $d$ declare c text; begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into c from information_schema.columns
   where table_schema = 'public' and table_name = '${t}' and is_generated = 'NEVER';
  execute format('insert into public.%I (%s) overriding system value select %s from json_populate_recordset(null::public.%I, $1) on conflict do nothing', '${t}', c, c, '${t}')
    using $${tag}$${data[i]}$${tag}$::json;
end $d$;`)
  }
  const selection = `array[${tables.map(t => `'${t}'`).join(",")}]::text[]`
  sql.push("set local session_replication_role = origin;", `do $controle_fks$
  declare fk record; non_nuls text; un_non_nul text; correspondance text; invalide boolean;
  begin
    -- Vérifier aussi les tables non restaurées qui pointent vers celles restaurées.
    for fk in select c.conname,c.conkey,c.confkey,c.conrelid,c.confrelid,c.confmatchtype,
      ns.nspname as schema_enfant, r.relname as enfant, np.nspname as schema_parent, p.relname as parent
      from pg_constraint c join pg_class r on r.oid=c.conrelid join pg_namespace ns on ns.oid=r.relnamespace
      join pg_class p on p.oid=c.confrelid join pg_namespace np on np.oid=p.relnamespace
      where c.contype='f' and ((ns.nspname='public' and r.relname=any(${selection}))
        or (np.nspname='public' and p.relname=any(${selection})))
    loop
      select string_agg(format('f.%I is not null',a.attname),' and '),
             string_agg(format('f.%I is not null',a.attname),' or '),
             string_agg(format('f.%I = p.%I',a.attname,b.attname),' and ')
        into non_nuls,un_non_nul,correspondance
        from unnest(fk.conkey,fk.confkey) k(enfant,parent)
        join pg_attribute a on a.attrelid=fk.conrelid and a.attnum=k.enfant
        join pg_attribute b on b.attrelid=fk.confrelid and b.attnum=k.parent;
      execute format('select exists(select 1 from %I.%I f where (%s) and not exists(select 1 from %I.%I p where %s))',
        fk.schema_enfant,fk.enfant,non_nuls,fk.schema_parent,fk.parent,correspondance) into invalide;
      if invalide then raise exception 'Restauration annulée : clé étrangère % invalide',fk.conname; end if;
      if fk.confmatchtype='f' then
        execute format('select exists(select 1 from %I.%I f where (%s) and not (%s))',fk.schema_enfant,fk.enfant,un_non_nul,non_nuls) into invalide;
        if invalide then raise exception 'Restauration annulée : clé étrangère composite % invalide',fk.conname; end if;
      end if;
    end loop;
  end $controle_fks$;`, "commit;")
  return { sql: sql.join("\n") + "\n", tables: tables.length, lignes: tables.reduce((n,t) => n+(contenu[`public.${t}`] as unknown[]).length,0) }
}
