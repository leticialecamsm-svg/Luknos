'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileText, Folder, Plus, Trash2, RotateCcw, Loader2, Link as LinkIcon, ChevronRight } from 'lucide-react'
import { createDocument, restoreDocument, type DocumentSummary } from '@/lib/documents/actions'
import { formatDate, cn } from '@/lib/utils'
import { useNotes, folderPath } from './NotesContext'

function when(iso: string) {
  const d = new Date(iso)
  return new Date().toDateString() === d.toDateString()
    ? `hoje, ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : formatDate(iso)
}

export function DocumentsClient({
  folderId, trash, trashed,
}: {
  folderId: string | null
  trash: boolean
  trashed: DocumentSummary[]
}) {
  const notes = useNotes()!
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [trashList, setTrashList] = useState(trashed)

  const folder = folderId ? notes.folders.find(f => f.id === folderId) ?? null : null
  const path = folderPath(notes.folders, folderId)
  const subfolders = notes.folders.filter(f => f.parent_id === (folderId ?? null))

  const list = trash
    ? trashList
    : [...notes.docs]
        .filter(d => (folderId ? d.folder_id === folderId : true))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))

  async function handleNew() {
    setCreating(true)
    const res = await createDocument({ title: '', folder_id: folderId })
    setCreating(false)
    if ('error' in res) return
    const now = new Date().toISOString()
    notes.addDoc({
      id: res.id, title: '', solicitation_id: null, solicitation_number: null, solicitation_title: null,
      stage: null, created_by: null, creator_name: null, updated_by: null, updater_name: null,
      created_at: now, updated_at: now, folder_id: folderId, icon: null, deleted_at: null,
    })
    router.push(`/documentos/${res.id}`)
  }

  async function handleRestore(d: DocumentSummary) {
    setTrashList(l => l.filter(x => x.id !== d.id))
    notes.addDoc({ ...d, deleted_at: null })
    await restoreDocument(d.id)
  }

  const title = trash ? 'Lixeira' : folder ? folder.name : 'Todas as anotações'

  return (
    <div className="max-w-5xl mx-auto px-10 py-10">
      {path.length > 1 && (
        <nav className="flex items-center gap-1 text-[13px] text-gray-400 mb-2">
          {path.slice(0, -1).map(p => (
            <span key={p.id} className="flex items-center gap-1">
              <Link href={`/documentos?pasta=${p.id}`} className="hover:text-gray-700">{p.name}</Link>
              <ChevronRight className="w-3 h-3" />
            </span>
          ))}
        </nav>
      )}
      <div className="flex items-center gap-3 mb-1">
        {trash ? <Trash2 className="w-7 h-7 text-gray-400" /> : folder ? <Folder className="w-7 h-7 text-amber-500" /> : null}
        <h1 className="flex-1 text-[32px] font-bold text-gray-900 tracking-tight">{title}</h1>
        {!trash && (
          <button onClick={handleNew} disabled={creating} className="btn-primary flex items-center gap-1.5 px-3 py-1.5 text-sm">
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Nova anotação
          </button>
        )}
      </div>
      <p className="text-sm text-gray-400 mb-8">
        {trash
          ? 'Anotações excluídas. Restaure para voltar a usar.'
          : `${list.length} ${list.length === 1 ? 'anotação' : 'anotações'}${folder ? ' nesta pasta' : ''}`}
      </p>

      {!trash && folderId && subfolders.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-6">
          {subfolders.map(f => (
            <Link key={f.id} href={`/documentos?pasta=${f.id}`}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 text-sm text-gray-700 hover:bg-gray-50">
              <Folder className="w-4 h-4 text-amber-500" /> {f.name}
            </Link>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <FileText className="w-10 h-10 mx-auto mb-3 text-gray-200" />
          <p className="text-sm">{trash ? 'A lixeira está vazia' : 'Nenhuma anotação aqui ainda'}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {list.map(d => {
            const fp = folderPath(notes.folders, d.folder_id)
            const card = (
              <>
                <div className="flex items-start gap-2 mb-2">
                  {d.icon ? <span className="text-xl leading-none">{d.icon}</span> : <FileText className="w-5 h-5 text-gray-300 shrink-0" />}
                  <p className="flex-1 font-semibold text-gray-800 text-[15px] leading-snug line-clamp-2">{d.title || 'Sem título'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400 mt-auto">
                  {!folderId && fp.length > 0 && (
                    <span className="flex items-center gap-1"><Folder className="w-3 h-3" />{fp.map(f => f.name).join(' / ')}</span>
                  )}
                  {d.solicitation_number && (
                    <span className="flex items-center gap-1 text-brand-600"><LinkIcon className="w-3 h-3" />Sol. #{d.solicitation_number}</span>
                  )}
                  <span>{when(trash && d.deleted_at ? d.deleted_at : d.updated_at)}{d.updater_name ? ` · ${d.updater_name.split(' ')[0]}` : ''}</span>
                </div>
              </>
            )
            return trash ? (
              <div key={d.id} className="flex flex-col min-h-[110px] p-4 rounded-xl border border-gray-200 bg-white">
                {card}
                <button onClick={() => handleRestore(d)}
                  className="mt-3 self-start flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline">
                  <RotateCcw className="w-3.5 h-3.5" /> Restaurar
                </button>
              </div>
            ) : (
              <Link key={d.id} href={`/documentos/${d.id}`}
                className={cn('flex flex-col min-h-[110px] p-4 rounded-xl border border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm transition-all')}>
                {card}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
