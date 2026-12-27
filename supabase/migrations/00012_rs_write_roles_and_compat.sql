-- Columns/constraints the RS payment UI relies on (prod already has most of them).
ALTER TABLE payment_records
  ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id),
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id),
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE payment_records ALTER COLUMN payer_name DROP NOT NULL;
ALTER TABLE monthly_charges DROP CONSTRAINT IF EXISTS monthly_charges_status_check;
ALTER TABLE payment_records DROP CONSTRAINT IF EXISTS payment_records_status_check;

-- Viewers (users.role = 'viewer') may read but not write.
CREATE OR REPLACE FUNCTION public.rs_can_write() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role <> 'viewer');
$$;
REVOKE ALL ON FUNCTION public.rs_can_write() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rs_can_write() TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['properties','rooms','tenants','monthly_charges','payment_records',
    'bank_accounts','bank_transactions','documents','document_categories','property_expenses','property_ledgers'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS rs_authenticated_all ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS rs_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS rs_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS rs_update ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS rs_delete ON public.%I', t);
    EXECUTE format('CREATE POLICY rs_select ON public.%I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY rs_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.rs_can_write())', t);
    EXECUTE format('CREATE POLICY rs_update ON public.%I FOR UPDATE TO authenticated USING (public.rs_can_write()) WITH CHECK (public.rs_can_write())', t);
    EXECUTE format('CREATE POLICY rs_delete ON public.%I FOR DELETE TO authenticated USING (public.rs_can_write())', t);
  END LOOP;
END $$;
