-- PracticePilot prototype schema. Run this entire file in Supabase SQL Editor.
-- Each table is private to the signed-in user through Row Level Security (RLS).

create extension if not exists pgcrypto;

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  industry text,
  contact_name text,
  contact_email text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  name text not null,
  status text not null default 'planning' check (status in ('planning', 'active', 'on_hold', 'completed')),
  due_date date,
  summary text,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  created_by text not null default 'manual' check (created_by in ('manual', 'ai_suggestion')),
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  title text not null,
  file_path text not null,
  file_type text,
  extracted_text text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists clients_user_id_idx on public.clients(user_id);
create index if not exists projects_user_id_idx on public.projects(user_id);
create index if not exists projects_client_id_idx on public.projects(client_id);
create index if not exists tasks_user_id_idx on public.tasks(user_id);
create index if not exists tasks_project_id_idx on public.tasks(project_id);
create index if not exists documents_user_id_idx on public.documents(user_id);
create index if not exists documents_client_id_idx on public.documents(client_id);

alter table public.clients enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.documents enable row level security;

drop policy if exists "Users can manage their own clients" on public.clients;
create policy "Users can manage their own clients" on public.clients
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can manage their own projects" on public.projects;
create policy "Users can manage their own projects" on public.projects
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (client_id is null or exists (select 1 from public.clients c where c.id = client_id))
  );

drop policy if exists "Users can manage their own tasks" on public.tasks;
create policy "Users can manage their own tasks" on public.tasks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
  );

drop policy if exists "Users can manage their own documents" on public.documents;
create policy "Users can manage their own documents" on public.documents
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (client_id is null or exists (select 1 from public.clients c where c.id = client_id))
  );

-- Private object-storage bucket for uploaded reference documents.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'consultancy-files',
  'consultancy-files',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ]
)
on conflict (id) do nothing;

drop policy if exists "Users can upload their own consultancy files" on storage.objects;
create policy "Users can upload their own consultancy files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'consultancy-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can read their own consultancy files" on storage.objects;
create policy "Users can read their own consultancy files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'consultancy-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Users can delete their own consultancy files" on storage.objects;
create policy "Users can delete their own consultancy files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'consultancy-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
