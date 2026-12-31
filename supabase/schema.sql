-- M&G NatureWorks CMS foundation
-- Run in the Supabase SQL Editor. Do not expose service_role credentials in the website.
create extension if not exists pgcrypto;

create table if not exists public.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('owner','content_admin','editor')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.cms_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  category text not null default '',
  description text not null default '',
  image_url text,
  sort_order integer not null default 0,
  status text not null default 'pending' check (status in ('pending','published','rejected')),
  submitted_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.cms_media (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  public_url text not null,
  caption text not null default '',
  status text not null default 'pending' check (status in ('pending','published','rejected')),
  submitted_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists cms_products_status_created_idx on public.cms_products(status,created_at desc);
create index if not exists cms_media_status_created_idx on public.cms_media(status,created_at desc);

create or replace function public.mg_current_role()
returns text language sql stable security definer set search_path=public
as $$ select role from public.admin_profiles where user_id=auth.uid() and active=true limit 1 $$;
create or replace function public.mg_is_owner()
returns boolean language sql stable security definer set search_path=public
as $$ select coalesce(public.mg_current_role()='owner',false) $$;

alter table public.admin_profiles enable row level security;
alter table public.cms_products enable row level security;
alter table public.cms_media enable row level security;

drop policy if exists "admins read own profile" on public.admin_profiles;
create policy "admins read own profile" on public.admin_profiles for select to authenticated using (user_id=auth.uid() or public.mg_is_owner());
drop policy if exists "owner manages profiles" on public.admin_profiles;
create policy "owner manages profiles" on public.admin_profiles for all to authenticated using (public.mg_is_owner()) with check (public.mg_is_owner());

drop policy if exists "public reads published products" on public.cms_products;
create policy "public reads published products" on public.cms_products for select to anon,authenticated using (status='published');
drop policy if exists "admins read products" on public.cms_products;
create policy "admins read products" on public.cms_products for select to authenticated using (public.mg_current_role() in ('owner','content_admin','editor'));
drop policy if exists "admins submit products" on public.cms_products;
create policy "admins submit products" on public.cms_products for insert to authenticated with check (public.mg_current_role() in ('owner','content_admin','editor') and submitted_by=auth.uid() and status='pending');
drop policy if exists "owner updates products" on public.cms_products;
create policy "owner updates products" on public.cms_products for update to authenticated using (public.mg_is_owner()) with check (public.mg_is_owner());
drop policy if exists "owner deletes products" on public.cms_products;
create policy "owner deletes products" on public.cms_products for delete to authenticated using (public.mg_is_owner());

drop policy if exists "public reads published media" on public.cms_media;
create policy "public reads published media" on public.cms_media for select to anon,authenticated using (status='published');
drop policy if exists "admins read media" on public.cms_media;
create policy "admins read media" on public.cms_media for select to authenticated using (public.mg_current_role() in ('owner','content_admin','editor'));
drop policy if exists "admins submit media" on public.cms_media;
create policy "admins submit media" on public.cms_media for insert to authenticated with check (public.mg_current_role() in ('owner','content_admin','editor') and submitted_by=auth.uid() and status='pending');
drop policy if exists "owner updates media" on public.cms_media;
create policy "owner updates media" on public.cms_media for update to authenticated using (public.mg_is_owner()) with check (public.mg_is_owner());
drop policy if exists "owner deletes media" on public.cms_media;
create policy "owner deletes media" on public.cms_media for delete to authenticated using (public.mg_is_owner());

-- Public image bucket: files are addressable by URL, but upload is authenticated and role-gated.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mg-media','mg-media',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "admins upload institute media" on storage.objects;
create policy "admins upload institute media" on storage.objects for insert to authenticated
with check (bucket_id='mg-media' and (storage.foldername(name))[1]=auth.uid()::text and public.mg_current_role() in ('owner','content_admin','editor'));
drop policy if exists "admins read institute media" on storage.objects;
create policy "admins read institute media" on storage.objects for select to authenticated
using (bucket_id='mg-media' and public.mg_current_role() in ('owner','content_admin','editor'));
drop policy if exists "owner deletes institute media" on storage.objects;
create policy "owner deletes institute media" on storage.objects for delete to authenticated
using (bucket_id='mg-media' and public.mg_is_owner());

-- IMPORTANT: create/invite auth users in Supabase first, then insert their exact auth.users UUIDs here.
-- The first owner profile must be provisioned manually by the project owner using SQL.
-- Example:
-- insert into public.admin_profiles(user_id,display_name,role)
-- select id,'Institute Owner','owner' from auth.users where email='owner@example.com';
-- insert into public.admin_profiles(user_id,display_name,role)
-- select id,'Content Admin','content_admin' from auth.users where email='staff@example.com';
