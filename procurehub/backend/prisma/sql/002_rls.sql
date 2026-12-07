-- Runs after migrations (as the admin/superuser connection).
-- Company isolation: every table with organization_id only shows and accepts rows
-- where organization_id = app.org_id, which withOrg() sets per transaction.
-- FORCE makes the policies apply to the table owner too. Superusers and BYPASSRLS
-- roles (the admin connection) still bypass them, which seed and cron rely on.

-- ---------- Privileges for the app role (least privilege) ----------

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM procurehub_app;

-- Shared reference data: read only.
GRANT SELECT ON suppliers, catalog_items, gst_registry_entries TO procurehub_app;

-- Company data: read and write (still filtered by RLS below).
GRANT SELECT, INSERT, UPDATE, DELETE ON
  organizations, users, cost_centers, contract_prices, carts, cart_items,
  requisitions, requisition_lines, approval_rules, approval_steps,
  purchase_orders, purchase_order_lines, goods_receipts, goods_receipt_lines,
  invoices, invoice_lines, knowledge_documents, document_chunks,
  notifications, counters
TO procurehub_app;

-- Logs are insert-only for the app: no UPDATE or DELETE.
GRANT SELECT, INSERT ON audit_logs, ai_interactions TO procurehub_app;

-- ---------- Row-level security ----------

-- organizations: a company only sees its own row.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON organizations;
CREATE POLICY org_isolation ON organizations
  USING (id = NULLIF(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.org_id', true), '')::uuid);

-- Tables where every row belongs to exactly one company.
-- NULLIF turns an unset app.org_id into NULL, so no rows match (instead of an error).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'cost_centers', 'contract_prices', 'carts', 'cart_items',
    'requisitions', 'requisition_lines', 'approval_rules', 'approval_steps',
    'purchase_orders', 'purchase_order_lines', 'goods_receipts', 'goods_receipt_lines',
    'invoices', 'invoice_lines', 'ai_interactions', 'notifications', 'audit_logs', 'counters'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I
         USING (organization_id = NULLIF(current_setting(''app.org_id'', true), '''')::uuid)
         WITH CHECK (organization_id = NULLIF(current_setting(''app.org_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END
$$;

-- Knowledge tables: organization_id NULL means "for every company" (readable by all),
-- but the app can only write rows for its own company.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['knowledge_documents', 'document_chunks']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I
         USING (organization_id IS NULL
                OR organization_id = NULLIF(current_setting(''app.org_id'', true), '''')::uuid)
         WITH CHECK (organization_id = NULLIF(current_setting(''app.org_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END
$$;

-- ---------- Vector index ----------

-- Prisma cannot declare HNSW indexes, so it lives here. Cosine distance for bge-small.
CREATE INDEX IF NOT EXISTS document_chunks_embedding_hnsw
  ON document_chunks USING hnsw (embedding vector_cosine_ops);
