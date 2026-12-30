/*
# Enable realtime notifications

1. Changes
- Adds the `notifications` table to the `supabase_realtime` publication so the
  app receives live INSERT events for the notification bell without polling.

2. Security
- Realtime respects RLS: clients only receive events for rows their JWT can
  read (notifications policy is user_id = auth.uid()).
*/

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;