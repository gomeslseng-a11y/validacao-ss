-- Validação das SS: rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem perder dados.
create table if not exists public.docs (
  path text primary key check (path ~ '^(ss/[A-Za-z0-9._-]{1,60}|base/planilha)$'),
  d jsonb not null check (jsonb_typeof(d) = 'object' and length(d::text) < 2000000),
  rev bigint not null default 1,
  em timestamptz not null default now(),
  por uuid
);

create or replace function public.docs_carimbo() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rev := case when tg_op = 'UPDATE' then old.rev + 1 else 1 end;
  new.em := now();
  new.por := auth.uid();
  return new;
end $$;
drop trigger if exists docs_carimbo on public.docs;
create trigger docs_carimbo before insert or update on public.docs
  for each row execute function public.docs_carimbo();

-- Só quem entrou com login lê e grava. Ninguém apaga linhas pelo aplicativo.
alter table public.docs enable row level security;
revoke all on public.docs from anon, authenticated;
grant select, insert, update on public.docs to authenticated;
drop policy if exists "equipe le" on public.docs;
drop policy if exists "equipe cria" on public.docs;
drop policy if exists "equipe altera" on public.docs;
create policy "equipe le" on public.docs for select to authenticated using (true);
create policy "equipe cria" on public.docs for insert to authenticated with check (true);
create policy "equipe altera" on public.docs for update to authenticated using (true) with check (true);

-- Fotos em armazenamento privado: JPEG de até 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];
drop policy if exists "equipe ve fotos" on storage.objects;
drop policy if exists "equipe envia fotos" on storage.objects;
drop policy if exists "equipe apaga fotos" on storage.objects;
create policy "equipe ve fotos" on storage.objects for select to authenticated using (bucket_id = 'fotos');
create policy "equipe envia fotos" on storage.objects for insert to authenticated with check (bucket_id = 'fotos');
create policy "equipe apaga fotos" on storage.objects for delete to authenticated using (bucket_id = 'fotos');
