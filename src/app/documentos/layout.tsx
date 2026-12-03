import { Sidebar } from '@/components/layout/Sidebar'
import { AppHeader } from '@/components/layout/AppHeader'
import { FloatingActionButton } from '@/components/ui/FloatingActionButton'
import { requirePageAccess } from '@/lib/access'
import { getDocuments, getFolders } from '@/lib/documents/actions'
import { NotesShell } from '@/components/documents/NotesShell'

export default async function DocumentosLayout({ children }: { children: React.ReactNode }) {
  const { profile, allowedPages, roleLabel } = await requirePageAccess('/documentos')
  const [docs, folders] = await Promise.all([getDocuments(), getFolders()])
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar user={profile} allowedPages={allowedPages} roleLabel={roleLabel} />
      <div className="flex-1 flex flex-col min-h-0 min-w-0">
        <AppHeader user={profile} roleLabel={roleLabel} />
        <main className="flex-1 min-w-0 min-h-0 overflow-hidden bg-white">
          <NotesShell initialDocs={docs} initialFolders={folders}>{children}</NotesShell>
        </main>
      </div>
      <FloatingActionButton currentUserId={profile.id} />
    </div>
  )
}
