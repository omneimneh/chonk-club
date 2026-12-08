-- A member's secret emoji combo (three emojis, in order), checked when they log
-- back in with the invite code and their name. Only a SHA-256 of it is kept.
-- Null means no combo yet: the invite code and the name are enough.
alter table public.members add column secret_hash text;
