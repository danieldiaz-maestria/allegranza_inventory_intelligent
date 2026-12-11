BEGIN;
ALTER TABLE public.allegranza_houses DROP CONSTRAINT allegranza_houses_check;
UPDATE public.allegranza_houses SET status='vendida',updated_at=now(),status_changed_at=now() WHERE delivered;
ALTER TABLE public.allegranza_houses ADD CONSTRAINT allegranza_houses_check CHECK (NOT delivered OR (NOT enabled AND status='vendida'));
COMMIT;