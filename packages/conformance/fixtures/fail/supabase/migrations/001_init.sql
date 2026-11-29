create table public.secrets (
  id uuid primary key,
  user_id uuid references auth.users (id),
  value text
);
