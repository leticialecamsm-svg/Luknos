-- Anotações estilo Notion: pastas (com subpastas), ícone por página e lixeira.
CREATE TABLE IF NOT EXISTS document_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Nova pasta',
  icon TEXT,
  parent_id UUID REFERENCES document_folders(id) ON DELETE CASCADE,
  position INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_document_folders_parent ON document_folders(parent_id);
ALTER TABLE document_folders ENABLE ROW LEVEL SECURITY;

ALTER TABLE documents ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES document_folders(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_documents_folder_id ON documents(folder_id);
