-- Every table that holds customer data carries customer_id and has row-level security.
-- 'shared' is the library every customer can read and no customer can change.

CREATE TABLE customers (id text PRIMARY KEY, name text NOT NULL);

CREATE TABLE users (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  name text NOT NULL,
  title text NOT NULL,
  role text NOT NULL CHECK (role IN ('platform_admin', 'customer_admin', 'member')),
  access_groups text[] NOT NULL
);

CREATE TABLE datasets (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE source_files (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  dataset_id text NOT NULL REFERENCES datasets ON DELETE CASCADE,
  file_name text NOT NULL,
  kind text NOT NULL,
  sha256 text NOT NULL,
  size_bytes bigint NOT NULL,
  access_group text NOT NULL CHECK (access_group IN ('all_staff', 'finance', 'operations')),
  used_for_training boolean NOT NULL,
  storage_path text NOT NULL,
  uploaded_by text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'failed')),
  page_count int NOT NULL DEFAULT 1,
  pages_skipped int NOT NULL DEFAULT 0,
  personal_data_masked int NOT NULL DEFAULT 0,
  duplicates_removed int NOT NULL DEFAULT 0,
  warnings jsonb NOT NULL DEFAULT '[]',
  UNIQUE (dataset_id, sha256)
);

CREATE TABLE dataset_versions (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  dataset_id text NOT NULL REFERENCES datasets ON DELETE CASCADE,
  version int NOT NULL,
  file_ids text[] NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (dataset_id, version)
);

CREATE TABLE passages (
  id bigserial PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  file_id text NOT NULL REFERENCES source_files ON DELETE CASCADE,
  page int NOT NULL,
  sheet text,
  row_no int,
  section text,
  text text NOT NULL,
  search tsvector GENERATED ALWAYS AS
    (to_tsvector('english', coalesce(section, '') || ' ' || text)) STORED
);
CREATE INDEX passages_search ON passages USING gin (search);
CREATE INDEX passages_file ON passages (customer_id, file_id, page, id);

CREATE TABLE training_examples (
  seq bigserial UNIQUE,
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  dataset_id text NOT NULL REFERENCES datasets ON DELETE CASCADE,
  file_id text REFERENCES source_files ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  source_file text NOT NULL,
  location text NOT NULL,
  quote text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('generated', 'uploaded', 'feedback')),
  status text NOT NULL CHECK (status IN ('pending', 'kept', 'removed')),
  split text NOT NULL CHECK (split IN ('train', 'test'))
);
CREATE INDEX examples_page ON training_examples (customer_id, dataset_id, seq DESC);

CREATE TABLE jobs (
  id bigserial PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'dead')),
  attempts int NOT NULL DEFAULT 0,
  run_after timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  error text
);
CREATE INDEX jobs_queue ON jobs (run_after, id) WHERE status IN ('queued', 'running');

CREATE TABLE conversations (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  user_id text NOT NULL REFERENCES users,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_user ON conversations (customer_id, user_id, updated_at DESC);

CREATE TABLE messages (
  seq bigserial UNIQUE,
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  conversation_id text NOT NULL REFERENCES conversations ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text,
  model_version text,
  sources jsonb,
  helper_calls jsonb,
  request_id text,
  degraded boolean,
  feedback jsonb,
  trace jsonb
);
CREATE INDEX messages_conversation ON messages (customer_id, conversation_id, seq);

CREATE TABLE feedback (
  id text PRIMARY KEY,
  customer_id text NOT NULL REFERENCES customers,
  message_id text NOT NULL UNIQUE REFERENCES messages ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  rating text NOT NULL CHECK (rating IN ('up', 'down')),
  reason text NOT NULL,
  user_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_for_training boolean NOT NULL DEFAULT false
);

CREATE TABLE activity (
  seq bigserial PRIMARY KEY,
  id text NOT NULL,
  customer_id text NOT NULL REFERENCES customers,
  at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  action text NOT NULL,
  target text NOT NULL,
  detail text
);
CREATE INDEX activity_page ON activity (customer_id, seq DESC);

-- ---- Customer separation, enforced by the database as a second line behind the queries.

GRANT USAGE ON SCHEMA public TO kc_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  datasets, source_files, dataset_versions, passages, training_examples,
  conversations, messages, feedback TO kc_app;
GRANT SELECT, INSERT ON activity, jobs TO kc_app;  -- the activity log is append only
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO kc_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['datasets', 'source_files', 'dataset_versions', 'passages',
    'training_examples', 'jobs', 'conversations', 'messages', 'feedback', 'activity']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY own_customer ON %I TO kc_app
         USING (customer_id = current_setting(''app.customer_id'', true))
         WITH CHECK (customer_id = current_setting(''app.customer_id'', true))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['source_files', 'passages']
  LOOP
    EXECUTE format(
      'CREATE POLICY shared_library ON %I FOR SELECT TO kc_app USING (customer_id = ''shared'')', t);
  END LOOP;
END $$;

-- ---- Demo accounts. Sign-in reads these through the owner connection only.

INSERT INTO customers VALUES
  ('org01', 'Northwind Components'), ('org02', 'Eastfield Textiles'),
  ('platform', 'Platform team'), ('shared', 'Shared library');
INSERT INTO users VALUES
  ('u_priya', 'org01', 'Priya', 'ESG programme manager', 'customer_admin', '{all_staff}'),
  ('u_rahul', 'org01', 'Rahul', 'Operations analyst', 'member', '{all_staff,operations}'),
  ('u_farah', 'org01', 'Farah', 'Finance controller', 'member', '{all_staff,finance}'),
  ('u_elena', 'org02', 'Elena', 'Sustainability head', 'customer_admin', '{all_staff}'),
  ('u_ops', 'platform', 'Sam', 'Platform team', 'platform_admin', '{all_staff}');
