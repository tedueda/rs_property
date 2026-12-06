-- RS Property core schema: 物件 → 部屋 → 入居者 → 請求/入金, 通帳取引, 書類, 物件費用
-- Additive and idempotent; existing data is kept.

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('properties','description'), ('properties','address'), ('properties','total_units'),
    ('monthly_charges','target_month'), ('monthly_charges','billed_total'),
    ('payment_records','difference_amount')
  ) AS v(t, col) LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=c.t AND column_name=c.col AND is_nullable='NO') THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP NOT NULL', c.t, c.col);
    END IF;
  END LOOP;
END $$;

ALTER TABLE properties ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS floor INTEGER,
  ADD COLUMN IF NOT EXISTS room_type TEXT,
  ADD COLUMN IF NOT EXISTS area_sqm NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS rent_amount NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS management_fee NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS water_fee NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS parking_fee NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS other_fee NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES rooms(id),
  ADD COLUMN IF NOT EXISTS payer_name TEXT,
  ADD COLUMN IF NOT EXISTS move_in_date DATE,
  ADD COLUMN IF NOT EXISTS move_out_date DATE,
  ADD COLUMN IF NOT EXISTS contract_end_date DATE,
  ADD COLUMN IF NOT EXISTS guarantee_company TEXT,
  ADD COLUMN IF NOT EXISTS guarantor TEXT,
  ADD COLUMN IF NOT EXISTS deposit NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS source_ledger_id UUID REFERENCES property_ledgers(id);
CREATE INDEX IF NOT EXISTS idx_tenants_room ON tenants(room_id);

ALTER TABLE monthly_charges
  ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES companies(id),
  ADD COLUMN IF NOT EXISTS property_id UUID REFERENCES properties(id),
  ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES rooms(id),
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id),
  ADD COLUMN IF NOT EXISTS charge_month TEXT,
  ADD COLUMN IF NOT EXISTS rent_amount NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS management_fee NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS other_charges NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12,0),
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,0) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_monthly_charges_tenant_month
  ON monthly_charges(tenant_id, charge_month) WHERE deleted_at IS NULL;

ALTER TABLE bank_transactions
  ADD COLUMN IF NOT EXISTS counterparty TEXT,
  ADD COLUMN IF NOT EXISTS match_status TEXT NOT NULL DEFAULT 'unmatched',
  ADD COLUMN IF NOT EXISTS import_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_transactions_import_key
  ON bank_transactions(bank_account_id, import_key) WHERE import_key IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE payment_records
  ADD COLUMN IF NOT EXISTS bank_transaction_id UUID REFERENCES bank_transactions(id),
  ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES rooms(id);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_name TEXT;

CREATE TABLE IF NOT EXISTS property_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES companies(id),
  property_id UUID NOT NULL REFERENCES properties(id),
  room_id UUID REFERENCES rooms(id),
  expense_date DATE NOT NULL,
  category TEXT NOT NULL,
  vendor_name TEXT,
  description TEXT,
  amount NUMERIC(12,0) NOT NULL DEFAULT 0,
  recurrence TEXT NOT NULL DEFAULT 'once',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_property_expenses_property ON property_expenses(property_id, expense_date);

-- Signed-in users only (previous policies allowed the anon key).
DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['properties','rooms','tenants','monthly_charges','payment_records',
    'bank_accounts','bank_transactions','documents','document_categories','property_expenses','property_ledgers'] LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY rs_authenticated_all ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
