-- 2026-12-29: the database step also moves work made with the local stand-in admin to the real admin.
-- Safe to run again: it only adds what is missing.
create table if not exists people (
  github_id bigint primary key,
  username  text not null,
  blocked   boolean not null default false,
  terms_at  timestamptz
);
-- A guest has no GitHub account: its number is negative, so it never meets a real GitHub number.
alter table people add column if not exists guest boolean not null default false;
-- When guest accounts were started, by a scrambled address, to limit how many one connection can make in a day.
create table if not exists guest_starts (
  address    text not null,
  created_at timestamptz not null default now()
);
create index if not exists guest_starts_address on guest_starts (address, created_at);
create table if not exists drafts (
  id         text primary key,
  owner      bigint not null references people,
  manifest   json not null,
  glsl       text not null,
  revision   int not null default 1,
  updated_at timestamptz not null default now()
);
create index if not exists drafts_owner on drafts (owner);
-- Earlier saves of a draft, newest 30 kept, so its author can look back and restore one.
create table if not exists draft_history (
  id       text not null,
  owner    bigint not null references people on delete cascade,
  revision int not null,
  manifest json not null,
  glsl     text not null,
  saved_at timestamptz not null,
  primary key (owner, id, revision)
);
create table if not exists submissions (
  number     bigserial primary key,
  id         text not null,
  owner      bigint references people,
  manifest   json not null,
  glsl       text not null,
  status     text not null default 'submitted' check (status in ('submitted', 'published', 'rejected')),
  note       text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists one_waiting on submissions (id) where status = 'submitted';
create index if not exists submissions_owner on submissions (owner);
-- Who made a save, when it was not the author: the admin can revise anyone's draft or waiting effect.
alter table drafts add column if not exists saved_by bigint;
alter table draft_history add column if not exists saved_by bigint;
alter table submissions add column if not exists edited_by bigint;
-- Every version ever published. Phones keep what they installed, so a number is never used twice.
create table if not exists versions (
  id       text not null,
  version  int not null,
  entry    json not null,
  code     text not null,
  picture  bytea not null,
  manifest json not null,
  source   text not null,
  listed   boolean not null,
  owner    bigint references people,
  primary key (id, version)
);
create unique index if not exists one_listed on versions (id) where listed;
-- The same effect for apps that set its controls themselves (version 2 of the code). Older versions have none.
alter table versions add column if not exists entry2 json;
alter table versions add column if not exists code2 text;
-- For sorting by newest. Versions published before this column existed have none.
alter table versions add column if not exists published_at timestamptz;
-- The effects built into the apps. This is their main copy: the app build takes them from here (pull.mjs), and
-- effects/fx/ in the repo is the backup. manifest keeps the apps' names for them (androidName, swiftCase) and the
-- version; publishing an update of one online moves it here too. picture is the app's own, 360 by 780.
create table if not exists builtins (
  id text primary key,
  position int not null,
  manifest json not null,
  glsl text not null,
  picture bytea,
  updated_at timestamptz not null default now()
);
-- The one signed list the app downloads. "text" is served exactly as it was signed.
create table if not exists list (
  one       boolean primary key default true check (one),
  seq       int not null,
  text      text not null,
  signature text not null,
  retired   json not null default '{}'
);
create table if not exists reports (
  number     bigserial primary key,
  id         text not null,
  reporter   bigint references people,
  reason     text not null,
  open       boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists one_open_report on reports (id, reporter) where open;
-- One row is one like: the key allows only one for each effect and device. Taking a like back deletes the row.
create table if not exists likes (
  id         text not null,
  device     text not null,
  created_at timestamptz not null default now(),
  primary key (id, device)
);
