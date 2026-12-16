CREATE TABLE public.workspace_recurring_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL CHECK (end_time > start_time),
  label text NOT NULL DEFAULT 'Blocked',
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_recurring_blocks TO authenticated;
GRANT ALL ON public.workspace_recurring_blocks TO service_role;

ALTER TABLE public.workspace_recurring_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can view workspace recurring blocks"
ON public.workspace_recurring_blocks FOR SELECT TO authenticated
USING (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can add workspace recurring blocks"
ON public.workspace_recurring_blocks FOR INSERT TO authenticated
WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can update workspace recurring blocks"
ON public.workspace_recurring_blocks FOR UPDATE TO authenticated
USING (public.is_workspace_member(workspace_id))
WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can delete workspace recurring blocks"
ON public.workspace_recurring_blocks FOR DELETE TO authenticated
USING (public.is_workspace_member(workspace_id));

CREATE INDEX workspace_recurring_blocks_workspace_day_idx
ON public.workspace_recurring_blocks (workspace_id, day_of_week);