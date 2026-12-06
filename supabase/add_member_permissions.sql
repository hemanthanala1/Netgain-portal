-- Allows a Founder to override role permissions for an individual team member.
-- NULL means the member inherits permissions from their assigned role.
ALTER TABLE public.team_members
ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT NULL;
