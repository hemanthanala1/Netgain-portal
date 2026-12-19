-- The import endpoint checks membership against the shared network configuration.
-- Keep the storage invariant independent of the number of configured networks.
alter table public.ads_reports drop constraint if exists ads_reports_platform_check,
  add constraint ads_reports_platform_check check (platform ~ '^[a-z][a-z0-9_]{0,39}$');
