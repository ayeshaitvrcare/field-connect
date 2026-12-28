-- Usernames may look like an email address. They are still only usernames.
alter table public.profiles drop constraint profiles_username_check;
alter table public.profiles add constraint profiles_username_check check (username ~ '^[a-z0-9._@-]{3,60}$');
