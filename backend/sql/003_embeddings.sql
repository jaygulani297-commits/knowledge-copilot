-- Search by meaning. The column stays empty until the model server has read the passage,
-- and search works by words alone until then.
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE passages ADD COLUMN embedding vector(384);
CREATE INDEX passages_unembedded ON passages (id) WHERE embedding IS NULL AND row_no IS NULL;
