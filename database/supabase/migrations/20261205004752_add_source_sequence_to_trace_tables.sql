-- Add source_sequence to preserve the original event order
-- before trace processing, filtering, and reordering.

ALTER TABLE public.raw_traces
ADD COLUMN IF NOT EXISTS source_sequence integer NULL;

ALTER TABLE public.traces
ADD COLUMN IF NOT EXISTS source_sequence integer NULL;