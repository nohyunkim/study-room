-- Room member names are read from profiles. Notify open rooms when a member renames.
alter publication supabase_realtime add table public.profiles;
