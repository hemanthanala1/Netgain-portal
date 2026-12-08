-- Create notifications table
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  type text NOT NULL DEFAULT 'info', -- 'info', 'warning', 'success'
  title text NOT NULL,
  body text NOT NULL,
  time text,
  read boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now()
);

-- Turn on row level security
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read and update their notifications
-- For now, allowing all authenticated users to see all notifications
-- Apply portal_workflow_notifications.sql for permission-scoped access.

-- Apply portal_workflow_notifications.sql for permission-scoped access.

-- Apply portal_workflow_notifications.sql for permission-scoped access.

-- Apply portal_workflow_notifications.sql for permission-scoped access.

-- Enable real-time for notifications table
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
