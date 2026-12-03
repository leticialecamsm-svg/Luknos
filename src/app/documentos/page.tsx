import { getDocuments } from '@/lib/documents/actions'
import { DocumentsClient } from '@/components/documents/DocumentsClient'

export const dynamic = 'force-dynamic'

export default async function DocumentosPage({ searchParams }: { searchParams: { pasta?: string; lixeira?: string } }) {
  const trash = searchParams.lixeira === '1'
  const trashed = trash
    ? (await getDocuments(undefined, { includeTrash: true })).filter(d => d.deleted_at)
    : []
  return <DocumentsClient folderId={searchParams.pasta ?? null} trash={trash} trashed={trashed} />
}
