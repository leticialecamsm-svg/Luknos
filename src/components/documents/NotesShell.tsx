'use client'

import { Suspense } from 'react'
import { PanelLeftOpen } from 'lucide-react'
import type { DocumentFolder, DocumentSummary } from '@/lib/documents/actions'
import { NotesProvider, useNotes } from './NotesContext'
import { NotesSidebar } from './NotesSidebar'

function Inner({ children }: { children: React.ReactNode }) {
  const { sidebarOpen, setSidebarOpen } = useNotes()!
  return (
    <div className="flex h-full min-h-0">
      {sidebarOpen && (
        <Suspense fallback={<div className="w-[260px] shrink-0 bg-[#f8f8f7] border-r border-gray-200/80" />}>
          <NotesSidebar />
        </Suspense>
      )}
      <div className="relative flex-1 min-w-0 overflow-y-auto bg-white" id="notes-scroll">
        {!sidebarOpen && (
          <button
            type="button"
            title="Mostrar menu de anotações"
            onClick={() => setSidebarOpen(true)}
            className="absolute left-3 top-3 z-20 p-1.5 rounded-md text-gray-500 hover:bg-gray-100"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}

export function NotesShell({
  initialDocs, initialFolders, children,
}: {
  initialDocs: DocumentSummary[]
  initialFolders: DocumentFolder[]
  children: React.ReactNode
}) {
  return (
    <NotesProvider initialDocs={initialDocs} initialFolders={initialFolders}>
      <Inner>{children}</Inner>
    </NotesProvider>
  )
}
