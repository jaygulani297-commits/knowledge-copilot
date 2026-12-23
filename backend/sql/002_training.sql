-- Training runs and model versions. A run keeps everything needed to explain and repeat it.

CREATE TABLE training_jobs (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  name text NOT NULL,
  dataset_id text NOT NULL,
  dataset_name text NOT NULL,
  dataset_version int NOT NULL,
  file_ids text[] NOT NULL DEFAULT '{}',
  base_model text NOT NULL,
  preset text NOT NULL CHECK (preset IN ('quick', 'standard')),
  settings jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'evaluating', 'completed', 'failed', 'cancelled')),
  progress int NOT NULL DEFAULT 0,
  gpu text NOT NULL DEFAULT 'Waiting for a GPU',
  code_version text NOT NULL,
  cost_usd float NOT NULL DEFAULT 0,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  checkpoint_step int,
  total_steps int NOT NULL DEFAULT 0,
  loss jsonb NOT NULL DEFAULT '[]',
  logs jsonb NOT NULL DEFAULT '[]',
  error text,
  model_version_id text,
  cancel_requested boolean NOT NULL DEFAULT false,
  idempotency_key text NOT NULL,
  UNIQUE (customer_id, idempotency_key)
);

CREATE TABLE model_versions (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  name text NOT NULL,
  base_model text NOT NULL,
  dataset_name text NOT NULL,
  dataset_version int NOT NULL,
  file_ids text[] NOT NULL DEFAULT '{}',
  job_id text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
  is_default boolean NOT NULL DEFAULT false,
  scores jsonb NOT NULL,
  comparison jsonb,
  sha256 text NOT NULL,
  trained_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  blocked_reason text
);
CREATE UNIQUE INDEX one_default_model ON model_versions (customer_id) WHERE is_default;

GRANT SELECT, INSERT, UPDATE ON training_jobs, model_versions TO kc_app;
ALTER TABLE training_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_customer ON training_jobs TO kc_app
  USING (customer_id = current_setting('app.customer_id', true))
  WITH CHECK (customer_id = current_setting('app.customer_id', true));
CREATE POLICY own_customer ON model_versions TO kc_app
  USING (customer_id = current_setting('app.customer_id', true))
  WITH CHECK (customer_id = current_setting('app.customer_id', true));
CREATE POLICY shared_library ON model_versions FOR SELECT TO kc_app USING (customer_id = 'shared');
