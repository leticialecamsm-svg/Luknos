'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  Check, Loader2, ExternalLink, Link as LinkIcon, X, ChevronDown, ChevronRight,
  Folder, FolderInput, MoreHorizontal, Trash2, Smile, RotateCcw,
} from 'lucide-react'
import {
  getSolicitationsList, trashDocument, restoreDocument,
  type DocumentFull, type SolicitationOption, type DocumentFolder,
} from '@/lib/documents/actions'
import { DocumentEditor } from '@/components/documents/DocumentEditor'
import { formatDate, cn } from '@/lib/utils'
import { useNotes, folderPath } from './NotesContext'

const STAGE_LABELS: Record<string, string> = {
  visita: 'Visita',
  projeto: 'Projeto',
  orcamento: 'Orçamento',
  negociacao: 'Negociação',
  compra: 'Compra',
  expedicao: 'Expedição',
  instalacao: 'Instalação',
  posVenda: 'Pós-venda',
}
const STAGES = Object.entries(STAGE_LABELS)

const ICONS = Array.from(new Set([
  '📝', '📌', '📋', '✅', '💡', '⭐', '🔥', '🎯', '📅', '📞',
  '💰', '🧾', '📦', '🚚', '🏠', '🏢', '🔦', '⚡', '🔌', '🛒',
  '🎄', '🎁', '🤝', '👥', '📊', '📈', '🛠️', '📐', '🎨', '❗',
]))

type Patch = { title?: string; content?: any; solicitation_id?: string | null; stage?: string | null; icon?: string | null; folder_id?: string | null }

/** Fecha um popover ao clicar fora. */
function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open, close])
  return ref
}

function FolderPicker({
  folders, value, onPick, onClose,
}: {
  folders: DocumentFolder[]
  value: string | null
  onPick: (id: string | null) => void
  onClose: () => void
}) {
  const ref = useClickOutside(true, onClose)
  const rows: { f: DocumentFolder; depth: number }[] = []
  const walk = (parent: string | null, depth: number) => {
    folders.filter(f => f.parent_id === parent)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .forEach(f => { rows.push({ f, depth }); walk(f.id, depth + 1) })
  }
  walk(null, 0)
  return (
    <div ref={ref} className="absolute left-0 top-full mt-1 z-40 w-64 max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-[13px]">
      <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Mover para</p>
      <button type="button" onClick={() => onPick(null)}
        className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-100', value === null && 'font-medium text-brand-700')}>
        <X className="w-3.5 h-3.5 text-gray-400" /> Sem pasta
      </button>
      {rows.map(({ f, depth }) => (
        <button key={f.id} type="button" onClick={() => onPick(f.id)}
          className={cn('w-full flex items-center gap-2 py-1.5 pr-3 text-left hover:bg-gray-100', value === f.id && 'font-medium text-brand-700')}
          style={{ paddingLeft: 12 + depth * 14 }}>
          {f.icon ? <span className="w-3.5 text-center">{f.icon}</span> : <Folder className="w-3.5 h-3.5 text-amber-500" />}
          <span className="truncate">{f.name}</span>
          {value === f.id && <Check className="w-3.5 h-3.5 ml-auto" />}
        </button>
      ))}
      {rows.length === 0 && <p className="px-3 py-2 text-xs text-gray-400">Nenhuma pasta criada ainda. Crie no menu ao lado.</p>}
    </div>
  )
}

export function DocumentDetailClient({ doc }: { doc: DocumentFull }) {
  const router = useRouter()
  const notes = useNotes()
  const folders = notes?.folders ?? []

  const [title, setTitle] = useState(doc.title)
  const [icon, setIcon] = useState<string | null>(doc.icon)
  const [folderId, setFolderId] = useState<string | null>(doc.folder_id)
  const [solicitationId, setSolicitationId] = useState<string | null>(doc.solicitation_id)
  const [solicitationNumber, setSolicitationNumber] = useState<number | null>(doc.solicitation_number)
  const [solicitationTitle, setSolicitationTitle] = useState<string | null>(doc.solicitation_title)
  const [stage, setStage] = useState<string | null>(doc.stage)
  const [trashed, setTrashed] = useState(!!doc.deleted_at)

  const [iconOpen, setIconOpen] = useState(false)
  const [folderOpen, setFolderOpen] = useState<'header' | 'menu' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const iconRef = useClickOutside(iconOpen, useCallback(() => setIconOpen(false), []))
  const menuRef = useClickOutside(menuOpen, useCallback(() => { setMenuOpen(false); setFolderOpen(null) }, []))
  const titleRef = useRef<HTMLTextAreaElement>(null)

  // ── Autosave: grava sozinho ~0,8 s depois da última alteração ──────────────
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle')
  const latest = useRef<Patch>({})
  const version = useRef(0)       // sobe a cada alteração
  const savedVersion = useRef(0)  // última versão confirmada no banco
  const inFlight = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const saveNow = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (inFlight.current || version.current === savedVersion.current) return
    inFlight.current = true
    const sending = version.current
    setSaveState('saving')
    try {
      const res = await fetch(`/api/documents/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(latest.current),
      })
      if (!res.ok) throw new Error(String(res.status))
      savedVersion.current = sending
      inFlight.current = false
      if (version.current !== sending) { void saveNow(); return }
      setSaveState('saved')
    } catch {
      inFlight.current = false
      setSaveState('error')
      timer.current = setTimeout(() => { void saveNow() }, 4000)
    }
  }, [doc.id])

  const patchSidebar = notes?.patchDoc
  const markChanged = useCallback((patch: Patch) => {
    latest.current = { ...latest.current, ...patch }
    version.current += 1
    setSaveState(s => (s === 'saving' ? s : 'dirty'))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void saveNow() }, 800)
    // mantém o menu lateral em dia
    const side: Record<string, any> = { updated_at: new Date().toISOString() }
    if ('title' in patch) side.title = patch.title
    if ('icon' in patch) side.icon = patch.icon
    if ('folder_id' in patch) side.folder_id = patch.folder_id
    if ('solicitation_id' in patch) side.solicitation_id = patch.solicitation_id
    patchSidebar?.(doc.id, side)
  }, [saveNow, patchSidebar, doc.id])

  // Ao sair do documento, envia o que faltar em segundo plano.
  useEffect(() => {
    const flushOnExit = () => {
      if (version.current === savedVersion.current) return
      if (timer.current) { clearTimeout(timer.current); timer.current = null }
      const body = JSON.stringify(latest.current)
      savedVersion.current = version.current
      fetch(`/api/documents/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: body.length < 60000,
      }).catch(() => {})
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (version.current !== savedVersion.current && JSON.stringify(latest.current).length >= 60000) {
        e.preventDefault(); e.returnValue = ''
      }
    }
    window.addEventListener('pagehide', flushOnExit)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('pagehide', flushOnExit)
      window.removeEventListener('beforeunload', onBeforeUnload)
      flushOnExit()
    }
  }, [doc.id])

  // Título em textarea que cresce com o texto (quebra linha como no Notion)
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = el.scrollHeight + 'px'
  }, [title])

  // Anotação nova (sem título): já começa com o cursor no título
  useEffect(() => {
    if (!doc.title) titleRef.current?.focus()
  }, [doc.title])

  // ── Solicitação ───────────────────────────────────────────────────────────
  const [solPickerOpen, setSolPickerOpen] = useState(false)
  const [solList, setSolList] = useState<SolicitationOption[]>([])
  const [solSearch, setSolSearch] = useState('')
  const [solLoading, setSolLoading] = useState(false)
  const solRef = useClickOutside(solPickerOpen, useCallback(() => { setSolPickerOpen(false); setSolSearch('') }, []))

  async function openSolPicker() {
    setSolPickerOpen(true)
    if (solList.length === 0) {
      setSolLoading(true)
      setSolList(await getSolicitationsList())
      setSolLoading(false)
    }
  }

  function selectSolicitation(sol: SolicitationOption) {
    setSolicitationId(sol.id)
    setSolicitationNumber(sol.number)
    setSolicitationTitle(sol.title)
    setSolPickerOpen(false)
    setSolSearch('')
    markChanged({ solicitation_id: sol.id })
  }

  function clearSolicitation() {
    setSolicitationId(null)
    setSolicitationNumber(null)
    setSolicitationTitle(null)
    setStage(null)
    markChanged({ solicitation_id: null, stage: null })
  }

  const filteredSols = solSearch.trim()
    ? solList.filter(s =>
        String(s.number).includes(solSearch) ||
        (s.title ?? '').toLowerCase().includes(solSearch.toLowerCase()) ||
        (s.client_name ?? '').toLowerCase().includes(solSearch.toLowerCase())
      )
    : solList

  // ── Pasta, ícone, lixeira ────────────────────────────────────────────────
  function pickFolder(id: string | null) {
    setFolderOpen(null)
    setMenuOpen(false)
    setFolderId(id)
    markChanged({ folder_id: id })
  }

  function pickIcon(v: string | null) {
    setIconOpen(false)
    setIcon(v)
    markChanged({ icon: v })
  }

  async function moveToTrash() {
    setMenuOpen(false)
    await saveNow()
    await trashDocument(doc.id)
    notes?.removeDoc(doc.id)
    router.push(folderId ? `/documentos?pasta=${folderId}` : '/documentos')
  }

  async function restore() {
    setTrashed(false)
    await restoreDocument(doc.id)
    notes?.addDoc({
      id: doc.id, title, solicitation_id: solicitationId, solicitation_number: solicitationNumber,
      solicitation_title: solicitationTitle, stage, created_by: doc.created_by, creator_name: doc.creator_name,
      updated_by: doc.updated_by, updater_name: doc.updater_name, created_at: doc.created_at,
      updated_at: new Date().toISOString(), folder_id: folderId, icon, deleted_at: null,
    })
  }

  const path = folderPath(folders, folderId)
  const currentFolder = path[path.length - 1] ?? null

  const updatedAt = new Date(doc.updated_at)
  const isToday = new Date().toDateString() === updatedAt.toDateString()
  const timeLabel = isToday
    ? `hoje às ${updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : `em ${formatDate(doc.updated_at)}`

  return (
    <div className="min-h-full">
      {/* Barra superior */}
      <div className="sticky top-0 z-30 flex items-center gap-2 pl-12 pr-4 h-11 bg-white/90 backdrop-blur">
        <nav className="flex-1 min-w-0 flex items-center gap-1 text-[13px] text-gray-500">
          {path.map(f => (
            <span key={f.id} className="flex items-center gap-1 shrink-0">
              <Link href={`/documentos?pasta=${f.id}`} className="px-1 py-0.5 rounded hover:bg-gray-100 truncate max-w-[160px]">{f.name}</Link>
              <ChevronRight className="w-3 h-3 text-gray-300" />
            </span>
          ))}
          <span className="px-1 truncate text-gray-700">{icon ? `${icon} ` : ''}{title || 'Sem título'}</span>
        </nav>

        <span className="text-xs text-gray-400 shrink-0">
          {saveState === 'saving' || saveState === 'dirty' ? (
            <span className="inline-flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />Salvando…</span>
          ) : saveState === 'saved' ? (
            <span className="inline-flex items-center gap-1 text-green-600"><Check className="w-3 h-3" />Salvo</span>
          ) : saveState === 'error' ? (
            <span className="text-red-500">Não salvou — tentando de novo…</span>
          ) : (
            <span>Editado {timeLabel}{doc.updater_name ? ` por ${doc.updater_name.split(' ')[0]}` : ''}</span>
          )}
        </span>

        <div ref={menuRef} className="relative shrink-0">
          <button type="button" onClick={() => setMenuOpen(o => !o)} title="Mais opções"
            className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100">
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1 z-40 w-52 bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-[13px]">
              <button type="button" onClick={() => setFolderOpen(o => (o === 'menu' ? null : 'menu'))}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-100">
                <FolderInput className="w-3.5 h-3.5" /> Mover para pasta…
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); setIconOpen(true) }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-100">
                <Smile className="w-3.5 h-3.5" /> {icon ? 'Trocar ícone' : 'Adicionar ícone'}
              </button>
              {!solicitationId && (
                <button type="button" onClick={() => { setMenuOpen(false); openSolPicker() }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-gray-700 hover:bg-gray-100">
                  <LinkIcon className="w-3.5 h-3.5" /> Vincular a solicitação
                </button>
              )}
              <div className="my-1 border-t border-gray-100" />
              <button type="button" onClick={moveToTrash}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-red-600 hover:bg-red-50">
                <Trash2 className="w-3.5 h-3.5" /> Mover para a lixeira
              </button>
              {folderOpen === 'menu' && (
                <div className="absolute right-full top-0 mr-1">
                  <div className="relative">
                    <FolderPicker folders={folders} value={folderId} onPick={pickFolder} onClose={() => {}} />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {trashed && (
        <div className="flex items-center justify-center gap-3 bg-red-50 text-red-700 text-sm py-2">
          Esta anotação está na lixeira.
          <button type="button" onClick={restore} className="inline-flex items-center gap-1 font-medium underline">
            <RotateCcw className="w-3.5 h-3.5" /> Restaurar
          </button>
        </div>
      )}

      <div className="max-w-[860px] mx-auto px-6 sm:px-14 pt-10 pb-32">
        {/* Ícone */}
        <div ref={iconRef} className="relative group/icon">
          {icon ? (
            <button type="button" onClick={() => setIconOpen(o => !o)} title="Trocar ícone"
              className="text-[56px] leading-none mb-3 rounded-lg hover:bg-gray-100 px-1 -ml-1">
              {icon}
            </button>
          ) : (
            <button type="button" onClick={() => setIconOpen(o => !o)}
              className="mb-2 flex items-center gap-1.5 text-[13px] text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md px-1.5 py-1 -ml-1.5 opacity-0 group-hover/icon:opacity-100 focus:opacity-100 transition-opacity">
              <Smile className="w-4 h-4" /> Adicionar ícone
            </button>
          )}
          {iconOpen && (
            <div className="absolute left-0 top-full z-40 mt-1 w-[300px] bg-white border border-gray-200 rounded-lg shadow-lg p-2">
              <div className="grid grid-cols-10 gap-0.5">
                {ICONS.map(e => (
                  <button key={e} type="button" onClick={() => pickIcon(e)}
                    className="h-7 w-7 rounded hover:bg-gray-100 text-lg leading-none">{e}</button>
                ))}
              </div>
              {icon && (
                <button type="button" onClick={() => pickIcon(null)}
                  className="mt-2 w-full text-xs text-gray-500 hover:bg-gray-100 rounded py-1">Remover ícone</button>
              )}
            </div>
          )}
        </div>

        {/* Título */}
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          onChange={e => { setTitle(e.target.value); markChanged({ title: e.target.value }) }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              ;(document.querySelector('#notes-editor .ProseMirror') as HTMLElement | null)?.focus()
            }
          }}
          placeholder="Sem título"
          className="w-full resize-none overflow-hidden text-[40px] leading-[1.2] font-bold tracking-tight text-gray-900 bg-transparent border-none outline-none placeholder:text-gray-200"
        />

        {/* Pasta + metadados */}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-gray-400">
          <div className="relative">
            <button type="button" onClick={() => setFolderOpen(o => (o === 'header' ? null : 'header'))}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 -ml-1.5 hover:bg-gray-100 hover:text-gray-600">
              Em
              {currentFolder ? (
                <span className="flex items-center gap-1 text-gray-600">
                  {currentFolder.icon ? <span>{currentFolder.icon}</span> : <Folder className="w-3.5 h-3.5 text-amber-500" />}
                  {currentFolder.name}
                </span>
              ) : (
                <span className="text-gray-500">Sem pasta</span>
              )}
              <ChevronDown className="w-3 h-3" />
            </button>
            {folderOpen === 'header' && (
              <FolderPicker folders={folders} value={folderId} onPick={pickFolder} onClose={() => setFolderOpen(null)} />
            )}
          </div>
          {doc.creator_name && (
            <span>Criado por <span className="text-gray-600">{doc.creator_name.split(' ')[0]}</span> em {formatDate(doc.created_at)}</span>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            {solicitationId ? (
              <>
                <Link
                  href={`/solicitacoes/${solicitationId}`}
                  className="flex items-center gap-1.5 text-brand-600 hover:text-brand-700 font-medium border border-brand-200 rounded-full px-3 py-0.5 bg-brand-50 hover:bg-brand-100 transition-colors"
                >
                  <LinkIcon className="w-3 h-3" />
                  Sol. #{solicitationNumber}{solicitationTitle ? ` · ${solicitationTitle}` : ''}
                  <ExternalLink className="w-3 h-3" />
                </Link>
                <div className="relative">
                  <select
                    value={stage ?? ''}
                    onChange={e => { setStage(e.target.value || null); markChanged({ stage: e.target.value || null }) }}
                    className="appearance-none text-xs border border-gray-200 rounded-full px-3 py-0.5 pr-6 bg-white text-gray-600 hover:border-gray-300 cursor-pointer outline-none"
                  >
                    <option value="">Sem etapa</option>
                    {STAGES.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
                </div>
                <button onClick={clearSolicitation} title="Remover vínculo"
                  className="p-1 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <div ref={solRef} className="relative">
                <button onClick={openSolPicker}
                  className="flex items-center gap-1.5 text-gray-400 hover:text-gray-600 rounded-md px-1.5 py-0.5 hover:bg-gray-100 transition-colors">
                  <LinkIcon className="w-3 h-3" />
                  Vincular a solicitação
                </button>
                {solPickerOpen && (
                  <div className="absolute left-0 top-full mt-1 w-80 bg-white border border-gray-200 rounded-xl shadow-lg z-50 p-2">
                    <input
                      autoFocus
                      value={solSearch}
                      onChange={e => setSolSearch(e.target.value)}
                      placeholder="Buscar por número ou cliente…"
                      className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 mb-2 outline-none focus:border-brand-400"
                    />
                    <div className="max-h-52 overflow-y-auto space-y-0.5">
                      {solLoading ? (
                        <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-gray-300" /></div>
                      ) : filteredSols.length === 0 ? (
                        <p className="text-center text-xs text-gray-400 py-4">Nenhuma solicitação encontrada</p>
                      ) : filteredSols.map(sol => (
                        <button key={sol.id} onClick={() => selectSolicitation(sol)}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-brand-50 transition-colors">
                          <span className="text-xs font-semibold text-brand-600">#{sol.number}</span>
                          {sol.title && <span className="text-xs text-gray-700 ml-1.5">{sol.title}</span>}
                          {sol.client_name && <p className="text-xs text-gray-400 mt-0.5">{sol.client_name}</p>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6" id="notes-editor">
          <DocumentEditor
            content={doc.content}
            onChange={json => markChanged({ content: json })}
            placeholder="Escreva algo, ou digite / para ver os comandos…"
          />
        </div>
      </div>
    </div>
  )
}
