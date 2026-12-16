'use client'

import { useMemo, useState } from 'react'
import { Folder, FolderPlus, LayoutGrid, List, Trash2, FileImage, ChevronRight, Pencil, Copy } from 'lucide-react'
import { createCadFolder, renameCadFolder, deleteCadFolder, moveCadFolder, moveCadDrawing, type CadDrawingRow, type CadFolderRow } from '@/lib/project-reading/cad-drawing-actions'
import { CadShareButton } from './CadShareButton'
import { CadProjetoModal, type EscolhaProjeto } from './CadProjetoModal'

interface Props {
  drawings: CadDrawingRow[]
  folders: CadFolderRow[]
  onOpen: (id: string) => void
  onDuplicate: (id: string, nome: string) => void
  onRename: (id: string, nome: string) => void
  onRemove: (id: string, nome: string) => void
  refresh: () => void
  onError: (msg: string) => void
  onProjeto: (tipo: 'pdf' | 'apresentacao', pasta: string, lista: EscolhaProjeto[], resumo: boolean) => void
}

const quando = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

// Galeria de desenhos com pastas (arrastar um desenho ou pasta pra dentro de outra pasta).
export function CadGaleria({ drawings, folders, onOpen, onDuplicate, onRename, onRemove, refresh, onError, onProjeto }: Props) {
  // a pasta aberta é lembrada ao voltar de um desenho
  const [atual, setAtualEstado] = useState<string | null>(() => (typeof window !== 'undefined' ? sessionStorage.getItem('cad-pasta') : null))
  const setAtual = (id: string | null) => { setAtualEstado(id); if (id) sessionStorage.setItem('cad-pasta', id); else sessionStorage.removeItem('cad-pasta') }
  const [projeto, setProjeto] = useState<null | 'pdf' | 'apresentacao'>(null)
  const [vista, setVista] = useState<'galeria' | 'lista'>(() => (typeof window !== 'undefined' && localStorage.getItem('cad-vista') === 'lista' ? 'lista' : 'galeria'))
  const [arrastando, setArrastando] = useState<{ tipo: 'd' | 'p'; id: string } | null>(null)
  const [alvo, setAlvo] = useState<string | 'raiz' | null>(null)

  const porId = useMemo(() => new Map(folders.map(f => [f.id, f])), [folders])
  const caminho = useMemo(() => { const out: CadFolderRow[] = []; for (let c = atual ? porId.get(atual) : undefined, n = 0; c && n < 50; n++) { out.unshift(c); c = c.parent ? porId.get(c.parent) : undefined } return out }, [atual, porId])
  const nomeCompleto = (f: CadFolderRow) => { const p: string[] = []; for (let c: CadFolderRow | undefined = f, n = 0; c && n < 50; n++) { p.unshift(c.name); c = c.parent ? porId.get(c.parent) : undefined } return p.join(' / ') }
  const subpastas = folders.filter(f => (f.parent ?? null) === atual)
  const visiveis = drawings.filter(d => (d.mine ? (porId.has(d.folder_id ?? '') ? d.folder_id : null) : null) === atual)
  const contar = (id: string) => drawings.filter(d => d.mine && d.folder_id === id).length + folders.filter(f => f.parent === id).length

  const trocarVista = (v: 'galeria' | 'lista') => { setVista(v); localStorage.setItem('cad-vista', v) }
  const falha = (r: { error?: string }) => { if (r.error) onError(r.error); refresh() }

  async function novaPasta() {
    const n = window.prompt('Nome da pasta:'); if (!n?.trim()) return
    falha(await createCadFolder(n, atual).catch(() => ({ error: 'Sem conexão' })))
  }
  async function renomearPasta(f: CadFolderRow) {
    const n = window.prompt('Nome da pasta:', f.name); if (!n?.trim()) return
    falha(await renameCadFolder(f.id, n).catch(() => ({ error: 'Sem conexão' })))
  }
  async function apagarPasta(f: CadFolderRow) {
    if (!window.confirm(`Apagar a pasta "${f.name}"? Os desenhos dentro dela NÃO são apagados: vão pra pasta de cima.`)) return
    if (atual === f.id) setAtual(f.parent)
    falha(await deleteCadFolder(f.id).catch(() => ({ error: 'Sem conexão' })))
  }
  async function mover(item: { tipo: 'd' | 'p'; id: string }, destino: string | null) {
    setArrastando(null); setAlvo(null)
    falha(await (item.tipo === 'd' ? moveCadDrawing(item.id, destino) : moveCadFolder(item.id, destino)).catch(() => ({ error: 'Sem conexão' })))
  }
  const soltar = (destino: string | null) => (e: React.DragEvent) => { e.preventDefault(); if (arrastando) mover(arrastando, destino) }
  const sobre = (k: string | 'raiz') => (e: React.DragEvent) => { if (arrastando) { e.preventDefault(); setAlvo(k) } }

  const seletorMover = (d: CadDrawingRow) => (
    <select value="" onChange={e => { const v = e.target.value; if (v) mover({ tipo: 'd', id: d.id }, v === '__raiz' ? null : v) }} title="Mover para uma pasta"
      className="text-[11px] border border-gray-200 rounded px-1 py-0.5 text-gray-500 bg-white max-w-[110px]">
      <option value="">Mover…</option>
      {d.folder_id && <option value="__raiz">Fora das pastas</option>}
      {folders.filter(f => f.id !== d.folder_id).map(f => <option key={f.id} value={f.id}>{nomeCompleto(f)}</option>)}
    </select>
  )

  const acoes = (d: CadDrawingRow) => (
    <div className="flex items-center gap-1.5 flex-wrap">
      <button onClick={() => onDuplicate(d.id, d.name)} title="Duplicar" className="text-gray-400 hover:text-gray-700"><Copy className="w-3.5 h-3.5" /></button>
      {d.mine && <button onClick={() => onRename(d.id, d.name)} title="Renomear" className="text-gray-400 hover:text-gray-700"><Pencil className="w-3.5 h-3.5" /></button>}
      {d.mine && folders.length > 0 && seletorMover(d)}
      {d.mine && <CadShareButton id={d.id} onChange={refresh} />}
      {d.mine && <button onClick={() => onRemove(d.id, d.name)} title="Apagar desenho" className="ml-auto text-gray-300 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>}
    </div>
  )
  const etiquetas = (d: CadDrawingRow) => (<>
    {!d.mine && <span className="ml-1 text-[10px] font-normal text-sky-700 bg-sky-50 rounded-full px-2 py-0.5">de {d.ownerName}</span>}
    {d.mine && d.shared > 0 && <span className="ml-1 text-[10px] font-normal text-gray-500 bg-gray-100 rounded-full px-2 py-0.5">com {d.shared}</span>}
  </>)

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <nav className="flex items-center gap-1 text-sm font-bold text-navy min-w-0 flex-wrap">
          <button onClick={() => setAtual(null)} onDragOver={sobre('raiz')} onDragLeave={() => setAlvo(null)} onDrop={soltar(null)}
            className={`px-1.5 py-0.5 rounded ${alvo === 'raiz' ? 'bg-brand-100' : 'hover:bg-gray-50'}`}>Meus desenhos</button>
          {caminho.map(f => (
            <span key={f.id} className="flex items-center gap-1">
              <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
              <button onClick={() => setAtual(f.id)} onDragOver={sobre(f.id)} onDragLeave={() => setAlvo(null)} onDrop={soltar(f.id)}
                className={`px-1.5 py-0.5 rounded ${alvo === f.id ? 'bg-brand-100' : 'hover:bg-gray-50'}`}>{f.name}</button>
            </span>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {atual && visiveis.length > 0 && (<>
            <button onClick={() => setProjeto('pdf')} className="text-xs font-semibold border border-brand-400 text-brand-600 rounded-lg px-2.5 py-1 hover:bg-brand-50">PDF da pasta</button>
            <button onClick={() => setProjeto('apresentacao')} className="text-xs font-semibold bg-brand-600 text-white rounded-lg px-2.5 py-1">Apresentação da pasta</button>
          </>)}
          <button onClick={novaPasta} className="flex items-center gap-1 text-xs font-medium border border-brand-400 text-brand-600 rounded-lg px-2.5 py-1 hover:bg-brand-50"><FolderPlus className="w-3.5 h-3.5" /> Nova pasta</button>
          <div className="flex border border-gray-200 rounded-lg overflow-hidden">
            <button onClick={() => trocarVista('galeria')} title="Galeria" className={`p-1.5 ${vista === 'galeria' ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}><LayoutGrid className="w-3.5 h-3.5" /></button>
            <button onClick={() => trocarVista('lista')} title="Lista" className={`p-1.5 ${vista === 'lista' ? 'bg-brand-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}><List className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>

      {projeto && atual && <CadProjetoModal tipo={projeto} pasta={porId.get(atual)?.name ?? ''} desenhos={visiveis} onClose={() => setProjeto(null)}
        onGerar={(lista, resumo) => { setProjeto(null); onProjeto(projeto, porId.get(atual)?.name ?? 'Projeto', lista, resumo) }} />}

      {subpastas.length === 0 && visiveis.length === 0 && (
        <p className="text-sm text-gray-400">{atual ? 'Pasta vazia. Arraste desenhos pra cá.' : 'Nenhum desenho salvo ainda. O que você abrir acima fica guardado aqui.'}</p>
      )}

      {vista === 'galeria' ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {subpastas.map(f => (
            <div key={f.id} draggable onDragStart={() => setArrastando({ tipo: 'p', id: f.id })} onDragEnd={() => { setArrastando(null); setAlvo(null) }}
              onDragOver={sobre(f.id)} onDragLeave={() => setAlvo(null)} onDrop={soltar(f.id)}
              className={`group border rounded-xl p-3 cursor-pointer flex flex-col gap-1 ${alvo === f.id ? 'border-brand-500 bg-brand-50' : 'border-gray-200 hover:border-brand-300 bg-gray-50/50'}`}
              onClick={() => setAtual(f.id)}>
              <Folder className="w-10 h-10 text-amber-400 fill-amber-100" />
              <p className="text-sm font-medium text-navy truncate">{f.name}</p>
              <div className="flex items-center text-[11px] text-gray-400">
                <span>{contar(f.id)} {contar(f.id) === 1 ? 'item' : 'itens'}</span>
                <span className="ml-auto hidden group-hover:flex gap-1.5" onClick={e => e.stopPropagation()}>
                  <button onClick={() => renomearPasta(f)} title="Renomear" className="hover:text-gray-700"><Pencil className="w-3.5 h-3.5" /></button>
                  <button onClick={() => apagarPasta(f)} title="Apagar pasta" className="hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                </span>
              </div>
            </div>
          ))}
          {visiveis.map(d => (
            <div key={d.id} draggable={d.mine} onDragStart={() => setArrastando({ tipo: 'd', id: d.id })} onDragEnd={() => { setArrastando(null); setAlvo(null) }}
              className="border border-gray-200 rounded-xl overflow-hidden bg-white hover:border-brand-300 hover:shadow-sm flex flex-col">
              <button onClick={() => onOpen(d.id)} className="block w-full aspect-[16/10] bg-[#1c1e23] flex items-center justify-center overflow-hidden">
                {d.thumb ? <img src={d.thumb} alt="" className="w-full h-full object-cover" draggable={false} /> : <FileImage className="w-8 h-8 text-gray-600" />}
              </button>
              <div className="p-2 space-y-1">
                <button onClick={() => onOpen(d.id)} className="block w-full text-left">
                  <span className="block text-sm font-medium text-navy truncate hover:text-brand-600">{d.name}{etiquetas(d)}</span>
                  <span className="block text-[11px] text-gray-400 truncate">{(d.size_bytes / 1e6).toFixed(1)} MB · {quando(d.updated_at)}</span>
                </button>
                {acoes(d)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {subpastas.map(f => (
            <div key={f.id} draggable onDragStart={() => setArrastando({ tipo: 'p', id: f.id })} onDragEnd={() => { setArrastando(null); setAlvo(null) }}
              onDragOver={sobre(f.id)} onDragLeave={() => setAlvo(null)} onDrop={soltar(f.id)}
              className={`flex items-center gap-3 py-2 px-1 rounded ${alvo === f.id ? 'bg-brand-50' : ''}`}>
              <Folder className="w-5 h-5 text-amber-400 fill-amber-100 shrink-0" />
              <button onClick={() => setAtual(f.id)} className="flex-1 text-left text-sm font-medium text-navy truncate">{f.name} <span className="text-[11px] font-normal text-gray-400">{contar(f.id)} itens</span></button>
              <button onClick={() => renomearPasta(f)} className="text-xs text-gray-500 underline">renomear</button>
              <button onClick={() => apagarPasta(f)} className="text-gray-300 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          {visiveis.map(d => (
            <div key={d.id} draggable={d.mine} onDragStart={() => setArrastando({ tipo: 'd', id: d.id })} onDragEnd={() => { setArrastando(null); setAlvo(null) }} className="flex items-center gap-3 py-2 px-1">
              <button onClick={() => onOpen(d.id)} className="w-14 h-9 rounded bg-[#1c1e23] overflow-hidden shrink-0 flex items-center justify-center">
                {d.thumb ? <img src={d.thumb} alt="" className="w-full h-full object-cover" draggable={false} /> : <FileImage className="w-4 h-4 text-gray-600" />}
              </button>
              <button onClick={() => onOpen(d.id)} className="flex-1 min-w-0 text-left">
                <span className="block text-sm font-medium text-navy truncate hover:text-brand-600">{d.name}{etiquetas(d)}</span>
                <span className="block text-xs text-gray-400 truncate">{d.file_name} · {(d.size_bytes / 1e6).toFixed(1)} MB · alterado em {quando(d.updated_at)}</span>
              </button>
              {acoes(d)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
