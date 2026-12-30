'use client'

// Aba "Equipe": desenhos e pastas de cada pessoa. Sem acesso, abre só pra ver e dá pra pedir pra editar.
import { useState } from 'react'
import { ChevronRight, Copy, FileImage, Folder, User } from 'lucide-react'
import type { CadEquipePessoa } from '@/lib/project-reading/cad-drawing-actions'

interface Props {
  pessoas: CadEquipePessoa[]
  onOpen: (id: string) => void
  onDuplicate: (id: string, nome: string) => void
  onPedir: (id: string) => void
}

const card = 'border border-gray-200 rounded-xl p-3 text-left hover:border-brand-300 bg-gray-50/50 flex flex-col gap-1'

export function CadEquipe({ pessoas, onOpen, onDuplicate, onPedir }: Props) {
  const [quem, setQuem] = useState<string | null>(null)
  const [pasta, setPasta] = useState<string | null>(null)
  const p = pessoas.find(x => x.id === quem)
  const porId = new Map(p?.folders.map(f => [f.id, f]))
  const caminho: CadEquipePessoa['folders'] = []
  for (let c = pasta ? porId.get(pasta) : undefined, n = 0; c && n < 50; n++) { caminho.unshift(c); c = c.parent ? porId.get(c.parent) : undefined }
  const pastas = p?.folders.filter(f => (f.parent ?? null) === pasta) ?? []
  const desenhos = p?.rows.filter(d => (porId.has(d.folder_id ?? '') ? d.folder_id : null) === pasta) ?? []
  const n = (v: number, um: string, muitos: string) => `${v} ${v === 1 ? um : muitos}`

  if (!pessoas.length) return <p className="text-sm text-gray-400">Ninguém da equipe tem desenhos ainda.</p>
  return (
    <div>
      <nav className="flex items-center gap-1 text-sm font-bold text-navy mb-3 flex-wrap">
        <button onClick={() => { setQuem(null); setPasta(null) }} className="px-1.5 py-0.5 rounded hover:bg-gray-50">Equipe</button>
        {p && <><ChevronRight className="w-3.5 h-3.5 text-gray-400" /><button onClick={() => setPasta(null)} className="px-1.5 py-0.5 rounded hover:bg-gray-50">{p.nome}</button></>}
        {caminho.map(f => <span key={f.id} className="flex items-center gap-1"><ChevronRight className="w-3.5 h-3.5 text-gray-400" /><button onClick={() => setPasta(f.id)} className="px-1.5 py-0.5 rounded hover:bg-gray-50">{f.name}</button></span>)}
      </nav>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
        {!p && pessoas.map(x => (
          <button key={x.id} onClick={() => setQuem(x.id)} className={card}>
            <User className="w-9 h-9 text-brand-400" />
            <span className="text-sm font-medium text-navy truncate">{x.nome}</span>
            <span className="text-[11px] text-gray-400">{n(x.rows.length, 'desenho', 'desenhos')} · {n(x.folders.length, 'pasta', 'pastas')}</span>
          </button>
        ))}
        {pastas.map(f => {
          const itens = p!.rows.filter(d => d.folder_id === f.id).length + p!.folders.filter(s => s.parent === f.id).length
          return (
            <button key={f.id} onClick={() => setPasta(f.id)} className={card}>
              <Folder className="w-9 h-9 text-amber-400 fill-amber-100" />
              <span className="text-sm font-medium text-navy truncate">{f.name}</span>
              <span className="text-[11px] text-gray-400">{n(itens, 'item', 'itens')}</span>
            </button>
          )
        })}
        {desenhos.map(d => (
          <div key={d.id} className="border border-gray-200 rounded-xl overflow-hidden bg-white hover:border-brand-300 flex flex-col">
            <button onClick={() => onOpen(d.id)} className="w-full aspect-[16/10] bg-[#1c1e23] flex items-center justify-center overflow-hidden">
              {d.thumb ? <img src={d.thumb} alt="" className="w-full h-full object-cover" /> : <FileImage className="w-8 h-8 text-gray-600" />}
            </button>
            <div className="p-2 flex items-start gap-2">
              <button onClick={() => onOpen(d.id)} className="flex-1 min-w-0 text-left">
                <span className="block text-sm font-medium text-navy truncate">{d.name}</span>
                <span className="block text-[11px] text-gray-400 truncate">{new Date(d.updated_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{d.oculto ? ' · oculto da equipe' : ''}</span>
              </button>
              <button onClick={() => onDuplicate(d.id, d.name)} title="Copiar para mim" className="text-gray-400 hover:text-gray-700"><Copy className="w-3.5 h-3.5" /></button>
            </div>
            {!d.acesso && (d.pedido
              ? <span className="mx-2 mb-2 text-center text-[11px] text-amber-700 bg-amber-50 rounded-lg py-1">Pedido enviado</span>
              : <button onClick={() => onPedir(d.id)} className="mx-2 mb-2 text-[11px] font-medium border border-brand-400 text-brand-600 rounded-lg py-1">Solicitar acesso</button>)}
          </div>
        ))}
      </div>
      {p && !pastas.length && !desenhos.length && <p className="text-sm text-gray-400">Pasta vazia.</p>}
    </div>
  )
}
