CREATE TABLE public.workspace_special_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  date date NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL CHECK (end_time > start_time),
  label text NOT NULL DEFAULT 'Special hours',
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_special_hours TO authenticated;
GRANT ALL ON public.workspace_special_hours TO service_role;

ALTER TABLE public.workspace_special_hours ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can view workspace special hours"
ON public.workspace_special_hours FOR SELECT TO authenticated
USING (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can add workspace special hours"
ON public.workspace_special_hours FOR INSERT TO authenticated
WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can update workspace special hours"
ON public.workspace_special_hours FOR UPDATE TO authenticated
USING (public.is_workspace_member(workspace_id))
WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY "Members can delete workspace special hours"
ON public.workspace_special_hours FOR DELETE TO authenticated
USING (public.is_workspace_member(workspace_id));

CREATE INDEX workspace_special_hours_workspace_date_idx
ON public.workspace_special_hours (workspace_id, date);