'use client'

// Estado compartilhado da tela de Anotações: o menu lateral (pastas + lista)
// fica montado no layout e não recarrega ao trocar de anotação; a página da
// anotação avisa aqui quando o título/ícone/pasta mudam para o menu acompanhar.

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { DocumentFolder, DocumentSummary } from '@/lib/documents/actions'

type NotesCtx = {
  docs: DocumentSummary[]
  folders: DocumentFolder[]
  patchDoc: (id: string, patch: Partial<DocumentSummary>) => void
  addDoc: (doc: DocumentSummary) => void
  removeDoc: (id: string) => void
  setFolders: React.Dispatch<React.SetStateAction<DocumentFolder[]>>
  setDocs: React.Dispatch<React.SetStateAction<DocumentSummary[]>>
  sidebarOpen: boolean
  setSidebarOpen: (v: boolean) => void
}

const Ctx = createContext<NotesCtx | null>(null)

export function NotesProvider({
  initialDocs, initialFolders, children,
}: {
  initialDocs: DocumentSummary[]
  initialFolders: DocumentFolder[]
  children: React.ReactNode
}) {
  const [docs, setDocs] = useState(initialDocs)
  const [folders, setFolders] = useState(initialFolders)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const patchDoc = useCallback((id: string, patch: Partial<DocumentSummary>) => {
    setDocs(ds => ds.map(d => (d.id === id ? { ...d, ...patch } : d)))
  }, [])
  const addDoc = useCallback((doc: DocumentSummary) => {
    setDocs(ds => [doc, ...ds.filter(d => d.id !== doc.id)])
  }, [])
  const removeDoc = useCallback((id: string) => {
    setDocs(ds => ds.filter(d => d.id !== id))
  }, [])

  const value = useMemo(
    () => ({ docs, folders, patchDoc, addDoc, removeDoc, setFolders, setDocs, sidebarOpen, setSidebarOpen }),
    [docs, folders, patchDoc, addDoc, removeDoc, sidebarOpen],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Fora da tela de Anotações (ex.: aba da solicitação) devolve null. */
export function useNotes() {
  return useContext(Ctx)
}

export function folderPath(folders: DocumentFolder[], id: string | null): DocumentFolder[] {
  const out: DocumentFolder[] = []
  const byId = new Map(folders.map(f => [f.id, f]))
  let cur = id ? byId.get(id) : undefined
  let guard = 0
  while (cur && guard++ < 20) {
    out.unshift(cur)
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined
  }
  return out
}
