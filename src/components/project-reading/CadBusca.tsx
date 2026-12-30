'use client'

// Busca em todos os desenhos que posso ver (os meus, os compartilhados e os da equipe), com o nome do dono.
import { FileImage } from 'lucide-react'
import type { CadDrawingRow, CadEquipePessoa, CadFolderRow } from '@/lib/project-reading/cad-drawing-actions'

const limpo = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function CadBusca({ termo, meus, pastas, equipe, onOpen, onPedir }: { termo: string; meus: CadDrawingRow[]; pastas: CadFolderRow[]; equipe: CadEquipePessoa[]; onOpen: (id: string) => void; onPedir: (id: string) => void }) {
  const daEquipe = equipe.flatMap(p => p.rows.map(d => ({ d, dono: p.nome, pasta: p.folders.find(f => f.id === d.folder_id)?.name })))
  const jaTem = new Set(daEquipe.map(x => x.d.id))
  const todos = [
    ...meus.filter(d => !jaTem.has(d.id)).map(d => ({ d, dono: d.mine ? 'Você' : d.ownerName ?? 'outra pessoa', pasta: pastas.find(f => f.id === d.folder_id)?.name })),
    ...daEquipe,
  ]
  const palavras = limpo(termo).split(/\s+/).filter(Boolean)
  const achados = todos.filter(x => { const t = limpo(`${x.d.name} ${x.d.file_name} ${x.dono} ${x.pasta ?? ''}`); return palavras.every(p => t.includes(p)) })
    .sort((a, b) => b.d.updated_at.localeCompare(a.d.updated_at))
  if (!achados.length) return <p className="text-sm text-gray-400">Nenhum projeto com &quot;{termo}&quot;.</p>
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
      {achados.map(({ d, dono, pasta }) => (
        <div key={d.id} className="border border-gray-200 rounded-xl overflow-hidden bg-white hover:border-brand-300 flex flex-col">
          <button onClick={() => onOpen(d.id)} className="w-full aspect-[16/10] bg-[#1c1e23] flex items-center justify-center overflow-hidden">
            {d.thumb ? <img src={d.thumb} alt="" className="w-full h-full object-cover" /> : <FileImage className="w-8 h-8 text-gray-600" />}
          </button>
          <button onClick={() => onOpen(d.id)} className="p-2 text-left">
            <span className="block text-sm font-medium text-navy truncate">{d.name}</span>
            <span className="inline-block text-[10px] text-sky-700 bg-sky-50 rounded-full px-2 py-0.5">{dono}</span>
            {pasta && <span className="ml-1 text-[11px] text-gray-400">{pasta}</span>}
          </button>
          {d.acesso === false && (d.pedido
            ? <span className="mx-2 mb-2 text-center text-[11px] text-amber-700 bg-amber-50 rounded-lg py-1">Pedido enviado</span>
            : <button onClick={() => onPedir(d.id)} className="mx-2 mb-2 text-[11px] font-medium border border-brand-400 text-brand-600 rounded-lg py-1">Solicitar acesso</button>)}
        </div>
      ))}
    </div>
  )
}
