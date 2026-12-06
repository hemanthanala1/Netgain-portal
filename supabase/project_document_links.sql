-- Link commercial documents to a single project so project value can be
-- reported once, while invoices remain separate billing records.
ALTER TABLE public.quotations ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL;
ALTER TABLE public.sows ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL;
ALTER TABLE public.agreements ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES public.projects(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_quotations_project_id ON public.quotations(project_id);
CREATE INDEX IF NOT EXISTS idx_invoices_project_id ON public.invoices(project_id);
CREATE INDEX IF NOT EXISTS idx_sows_project_id ON public.sows(project_id);
CREATE INDEX IF NOT EXISTS idx_agreements_project_id ON public.agreements(project_id);
