'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Plus, Search, Trash2,
  MoreHorizontal, Pencil, LayoutGrid, PanelLeftClose, X, Loader2, Clock,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConfirm } from '@/components/ui/useConfirm'
import {
  createDocument, createFolder, updateFolder, deleteFolder, moveDocument,
  type DocumentFolder, type DocumentSummary,
} from '@/lib/documents/actions'
import { useNotes } from './NotesContext'

const DRAG_MIME = 'application/x-luknos-doc'

function useExpanded() {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try { setExpanded(JSON.parse(localStorage.getItem('notes:expanded') || '{}')) } catch {}
  }, [])
  const toggle = (id: string, v?: boolean) => {
    setExpanded(prev => {
      const next = { ...prev, [id]: v ?? !prev[id] }
      try { localStorage.setItem('notes:expanded', JSON.stringify(next)) } catch {}
      return next
    })
  }
  return { expanded, toggle }
}

export function NotesSidebar() {
  const notes = useNotes()!
  const { docs, folders, setFolders, patchDoc, addDoc, setSidebarOpen } = notes
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const activeId = pathname.startsWith('/documentos/') ? pathname.split('/')[2] : null
  const { expanded, toggle } = useExpanded()
  const { confirm, ConfirmDialog } = useConfirm()

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [creating, setCreating] = useState<string | null>(null) // 'root' | folderId
  const [renaming, setRenaming] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  const byFolder = useMemo(() => {
    const m = new Map<string | null, DocumentSummary[]>()
    for (const d of docs) {
      const k = d.folder_id && folders.some(f => f.id === d.folder_id) ? d.folder_id : null
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(d)
    }
    m.forEach(list => list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt-BR')))
    return m
  }, [docs, folders])

  const childFolders = (parent: string | null) =>
    folders.filter(f => f.parent_id === parent).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))

  const countIn = (folderId: string): number =>
    (byFolder.get(folderId)?.length ?? 0) + childFolders(folderId).reduce((n, f) => n + countIn(f.id), 0)

  async function newNote(folderId: string | null) {
    setCreating(folderId ?? 'root')
    const res = await createDocument({ title: '', folder_id: folderId })
    setCreating(null)
    if ('error' in res) return
    const now = new Date().toISOString()
    addDoc({
      id: res.id, title: '', solicitation_id: null, solicitation_number: null, solicitation_title: null,
      stage: null, created_by: null, creator_name: null, updated_by: null, updater_name: null,
      created_at: now, updated_at: now, folder_id: folderId, icon: null, deleted_at: null,
    })
    if (folderId) toggle(folderId, true)
    router.push(`/documentos/${res.id}`)
  }

  async function newFolder(parent: string | null) {
    const res = await createFolder({ name: 'Nova pasta', parent_id: parent })
    if ('error' in res) return
    setFolders(fs => [...fs, res.folder])
    if (parent) toggle(parent, true)
    setRenaming(res.folder.id)
  }

  async function renameFolder(id: string, name: string) {
    setRenaming(null)
    const clean = name.trim() || 'Sem nome'
    setFolders(fs => fs.map(f => (f.id === id ? { ...f, name: clean } : f)))
    await updateFolder(id, { name: clean })
  }

  async function removeFolder(f: DocumentFolder) {
    const n = countIn(f.id)
    const ok = await confirm(
      n > 0
        ? `Excluir a pasta "${f.name}"? As ${n} anotações dentro dela vão para a lixeira.`
        : `Excluir a pasta "${f.name}"?`,
      'Excluir',
    )
    if (!ok) return
    // remove a pasta e as subpastas da tela
    const ids = new Set([f.id])
    let grew = true
    while (grew) {
      grew = false
      for (const x of folders) if (x.parent_id && ids.has(x.parent_id) && !ids.has(x.id)) { ids.add(x.id); grew = true }
    }
    setFolders(fs => fs.filter(x => !ids.has(x.id)))
    notes.setDocs(ds => ds.filter(d => !(d.folder_id && ids.has(d.folder_id))))
    await deleteFolder(f.id)
  }

  async function dropOn(folderId: string | null, e: React.DragEvent) {
    e.preventDefault()
    setDropTarget(null)
    const id = e.dataTransfer.getData(DRAG_MIME)
    if (!id) return
    const doc = docs.find(d => d.id === id)
    if (!doc || doc.folder_id === folderId) return
    patchDoc(id, { folder_id: folderId })
    if (folderId) toggle(folderId, true)
    await moveDocument(id, folderId)
  }

  const dropProps = (key: string, folderId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_MIME)) return
      e.preventDefault()
      if (dropTarget !== key) setDropTarget(key)
    },
    onDragLeave: () => setDropTarget(t => (t === key ? null : t)),
    onDrop: (e: React.DragEvent) => dropOn(folderId, e),
  })

  const q = query.trim().toLowerCase()
  const results = q ? docs.filter(d => (d.title || 'sem título').toLowerCase().includes(q)) : []
  const recents = [...docs].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5)
  const isTrash = pathname === '/documentos' && searchParams.get('lixeira') === '1'
  const isAll = pathname === '/documentos' && !isTrash && !searchParams.get('pasta')

  const api: TreeApi = {
    activeId, expanded, toggle, renaming, setRenaming, renameFolder, creating, newNote, newFolder,
    removeFolder, childFolders, byFolder, countIn, dropTarget, dropProps,
    activePastaId: pathname === '/documentos' ? searchParams.get('pasta') : null,
  }

  const loose = byFolder.get(null) ?? []

  return (
    <aside className="w-[260px] shrink-0 h-full flex flex-col bg-[#f8f8f7] border-r border-gray-200/80">
      {/* Cabeçalho */}
      <div className="flex items-center gap-1 px-3 pt-3 pb-2">
        <h2 className="flex-1 text-[15px] font-semibold text-gray-900">Anotações</h2>
        <button type="button" title="Buscar" onClick={() => setSearching(s => !s)}
          className={cn('p-1.5 rounded-md text-gray-500 hover:bg-gray-200/70', searching && 'bg-gray-200/70')}>
          <Search className="w-4 h-4" />
        </button>
        <button type="button" title="Recolher menu" onClick={() => setSidebarOpen(false)}
          className="p-1.5 rounded-md text-gray-500 hover:bg-gray-200/70">
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {searching && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') { setQuery(''); setSearching(false) } }}
              placeholder="Buscar anotações…"
              className="w-full bg-white border border-gray-200 rounded-md pl-7 pr-7 py-1.5 text-[13px] outline-none focus:border-brand-400" />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {/* Ações principais */}
        <button type="button" onClick={() => newNote(null)} disabled={creating === 'root'}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[13px] text-gray-700 hover:bg-gray-200/60">
          {creating === 'root' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Nova anotação
        </button>
        <Link href="/documentos"
          className={cn('flex items-center gap-2 px-2 py-1.5 rounded-md text-[13px] text-gray-700', isAll ? 'bg-gray-200/70 font-medium' : 'hover:bg-gray-200/60')}>
          <LayoutGrid className="w-4 h-4" /> Tudo
        </Link>

        {q ? (
          <Section title={`Resultados (${results.length})`}>
            {results.length === 0 && <p className="px-2 py-1 text-[12px] text-gray-400">Nada encontrado</p>}
            {results.map(d => <DocRow key={d.id} d={d} depth={-1} api={api} />)}
          </Section>
        ) : (
          <>
            {recents.length > 0 && (
              <Section title="Recentes" icon={Clock}>
                {recents.map(d => <DocRow key={d.id} d={d} depth={-1} api={api} />)}
              </Section>
            )}

            <Section
              title="Pastas"
              action={
                <button type="button" title="Nova pasta" onClick={() => newFolder(null)}
                  className="p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200">
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              }
            >
              {childFolders(null).map(f => <FolderNode key={f.id} f={f} depth={0} api={api} />)}
              {childFolders(null).length === 0 && (
                <button type="button" onClick={() => newFolder(null)}
                  className="w-full text-left px-2 py-1 text-[12px] text-gray-400 hover:text-gray-600">
                  + Criar a primeira pasta
                </button>
              )}
            </Section>

            <div {...dropProps('root', null)}
              className={cn('rounded-md transition-colors', dropTarget === 'root' && 'bg-brand-50 ring-1 ring-brand-200')}>
              <Section title="Sem pasta">
                {loose.map(d => <DocRow key={d.id} d={d} depth={-1} api={api} />)}
                {loose.length === 0 && <p className="px-2 py-1 text-[12px] text-gray-400">Arraste aqui para tirar da pasta</p>}
              </Section>
            </div>
          </>
        )}
      </div>

      <div className="border-t border-gray-200/80 px-2 py-2">
        <Link href="/documentos?lixeira=1"
          className={cn('flex items-center gap-2 px-2 py-1.5 rounded-md text-[13px] text-gray-600', isTrash ? 'bg-gray-200/70 font-medium' : 'hover:bg-gray-200/60')}>
          <Trash2 className="w-4 h-4" /> Lixeira
        </Link>
      </div>
      {ConfirmDialog}
    </aside>
  )
}


type TreeApi = {
  activeId: string | null
  expanded: Record<string, boolean>
  toggle: (id: string, v?: boolean) => void
  renaming: string | null
  setRenaming: (id: string | null) => void
  renameFolder: (id: string, name: string) => void
  creating: string | null
  newNote: (folderId: string | null) => void
  newFolder: (parent: string | null) => void
  removeFolder: (f: DocumentFolder) => void
  childFolders: (parent: string | null) => DocumentFolder[]
  byFolder: Map<string | null, DocumentSummary[]>
  countIn: (folderId: string) => number
  dropTarget: string | null
  dropProps: (key: string, folderId: string | null) => React.HTMLAttributes<HTMLDivElement>
  activePastaId: string | null
}

function DocRow({ d, depth, api }: { d: DocumentSummary; depth: number; api: TreeApi }) {
  const { activeId } = api
    return (
      <Link
        href={`/documentos/${d.id}`}
        draggable
        onDragStart={e => { e.dataTransfer.setData(DRAG_MIME, d.id); e.dataTransfer.effectAllowed = 'move' }}
        className={cn(
          'group flex items-center gap-1.5 pr-2 py-[5px] rounded-md text-[13px] transition-colors',
          activeId === d.id ? 'bg-gray-200/70 text-gray-900 font-medium' : 'text-gray-600 hover:bg-gray-100',
        )}
        style={{ paddingLeft: 8 + depth * 14 + 18 }}
      >
        {d.icon ? <span className="w-4 text-center text-[13px] leading-none">{d.icon}</span> : <FileText className="w-3.5 h-3.5 shrink-0 text-gray-400" />}
        <span className="truncate">{d.title || 'Sem título'}</span>
      </Link>
    )
  }

function FolderNode({ f, depth, api }: { f: DocumentFolder; depth: number; api: TreeApi }) {
  const { expanded, toggle, renaming, setRenaming, renameFolder, creating, newNote, newFolder, removeFolder, childFolders, byFolder, countIn, dropTarget, dropProps } = api
    const [menu, setMenu] = useState(false)
    const menuRef = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (!menu) return
      const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false) }
      document.addEventListener('mousedown', close)
      return () => document.removeEventListener('mousedown', close)
    }, [menu])

    const open = !!expanded[f.id]
    const kids = childFolders(f.id)
    const fdocs = byFolder.get(f.id) ?? []
    const activePasta = api.activePastaId === f.id

    return (
      <div>
        <div
          {...dropProps(f.id, f.id)}
          className={cn(
            'group relative flex items-center gap-1 pr-1 py-[5px] rounded-md text-[13px] cursor-pointer transition-colors',
            dropTarget === f.id ? 'bg-brand-100 ring-1 ring-brand-300' : activePasta ? 'bg-gray-200/70' : 'hover:bg-gray-100',
          )}
          style={{ paddingLeft: 4 + depth * 14 }}
          onClick={() => toggle(f.id)}
        >
          <ChevronRight className={cn('w-3.5 h-3.5 shrink-0 text-gray-400 transition-transform', open && 'rotate-90')} />
          {f.icon ? <span className="w-4 text-center leading-none">{f.icon}</span>
            : open ? <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-500" /> : <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />}
          {renaming === f.id ? (
            <input
              autoFocus
              defaultValue={f.name}
              onClick={e => e.stopPropagation()}
              onFocus={e => e.currentTarget.select()}
              onBlur={e => renameFolder(f.id, e.currentTarget.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') setRenaming(null)
              }}
              className="flex-1 min-w-0 bg-white border border-brand-300 rounded px-1 py-0 text-[13px] outline-none"
            />
          ) : (
            <Link
              href={`/documentos?pasta=${f.id}`}
              onClick={e => e.stopPropagation()}
              onDoubleClick={e => { e.preventDefault(); setRenaming(f.id) }}
              className="flex-1 min-w-0 truncate text-gray-700 font-medium hover:underline decoration-gray-300"
            >
              {f.name}
            </Link>
          )}
          <span className="text-[11px] text-gray-400 group-hover:hidden pr-1">{countIn(f.id) || ''}</span>
          <div className="hidden group-hover:flex items-center" onClick={e => e.stopPropagation()}>
            <button type="button" title="Nova anotação nesta pasta" onClick={() => newNote(f.id)}
              className="p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200">
              {creating === f.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
            <button type="button" title="Mais opções" onClick={() => setMenu(m => !m)}
              className="p-0.5 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-200">
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
          {menu && (
            <div ref={menuRef} onClick={e => e.stopPropagation()}
              className="absolute right-0 top-full mt-1 z-30 w-48 bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-[13px]">
              <MenuItem icon={Pencil} label="Renomear" onClick={() => { setMenu(false); setRenaming(f.id) }} />
              <MenuItem icon={Plus} label="Nova anotação aqui" onClick={() => { setMenu(false); newNote(f.id) }} />
              <MenuItem icon={FolderPlus} label="Nova subpasta" onClick={() => { setMenu(false); newFolder(f.id) }} />
              <div className="my-1 border-t border-gray-100" />
              <MenuItem icon={Trash2} label="Excluir pasta" danger onClick={() => { setMenu(false); removeFolder(f) }} />
            </div>
          )}
        </div>
        {open && (
          <div>
            {kids.map(k => <FolderNode key={k.id} f={k} depth={depth + 1} api={api} />)}
            {fdocs.map(d => <DocRow key={d.id} d={d} depth={depth} api={api} />)}
            {kids.length === 0 && fdocs.length === 0 && (
              <p className="text-[12px] text-gray-400 py-1" style={{ paddingLeft: 8 + depth * 14 + 18 }}>Vazia</p>
            )}
          </div>
        )}
      </div>
    )
  }


function Section({ title, icon: Icon, action, children }: {
  title: string
  icon?: React.ComponentType<{ className?: string }>
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="mt-4">
      <div className="flex items-center gap-1 px-2 mb-0.5">
        {Icon && <Icon className="w-3 h-3 text-gray-400" />}
        <p className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{title}</p>
        {action}
      </div>
      {children}
    </div>
  )
}

function MenuItem({ icon: Icon, label, onClick, danger }: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button type="button" onClick={onClick}
      className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-100', danger ? 'text-red-600' : 'text-gray-700')}>
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  )
}
