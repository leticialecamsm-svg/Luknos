'use client'

// Menu "/" no estilo Notion: digite / numa linha para inserir blocos.

import { Extension, type Editor, type Range } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionProps, type SuggestionKeyDownProps } from '@tiptap/suggestion'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  Type, Heading1, Heading2, Heading3, List, ListOrdered, ListChecks, ChevronRight,
  Quote, Code2, Table, Minus, Lightbulb, AlertTriangle, CheckCircle2, Info, CalendarDays,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type BlockItem = {
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  keywords: string[]
  group: string
  run: (editor: Editor, range?: Range) => void
}

const chain = (editor: Editor, range?: Range) => {
  const c = editor.chain().focus()
  return range ? c.deleteRange(range) : c
}

export const BLOCKS: BlockItem[] = [
  { group: 'Blocos básicos', title: 'Texto', description: 'Parágrafo simples', icon: Type, keywords: ['texto', 'paragrafo', 'p'],
    run: (e, r) => chain(e, r).setParagraph().run() },
  { group: 'Blocos básicos', title: 'Título 1', description: 'Título grande de seção', icon: Heading1, keywords: ['h1', 'titulo', 'cabecalho'],
    run: (e, r) => chain(e, r).setNode('heading', { level: 1 }).run() },
  { group: 'Blocos básicos', title: 'Título 2', description: 'Título médio', icon: Heading2, keywords: ['h2', 'titulo', 'subtitulo'],
    run: (e, r) => chain(e, r).setNode('heading', { level: 2 }).run() },
  { group: 'Blocos básicos', title: 'Título 3', description: 'Título pequeno', icon: Heading3, keywords: ['h3', 'titulo'],
    run: (e, r) => chain(e, r).setNode('heading', { level: 3 }).run() },
  { group: 'Blocos básicos', title: 'Lista com marcadores', description: 'Lista simples com •', icon: List, keywords: ['lista', 'bullet', 'marcador', 'ul'],
    run: (e, r) => chain(e, r).toggleBulletList().run() },
  { group: 'Blocos básicos', title: 'Lista numerada', description: 'Lista com 1, 2, 3', icon: ListOrdered, keywords: ['lista', 'numerada', 'ol', 'numero'],
    run: (e, r) => chain(e, r).toggleOrderedList().run() },
  { group: 'Blocos básicos', title: 'Lista de tarefas', description: 'Caixinhas para marcar', icon: ListChecks, keywords: ['tarefa', 'todo', 'check', 'checklist'],
    run: (e, r) => chain(e, r).toggleTaskList().run() },
  { group: 'Blocos básicos', title: 'Lista recolhível', description: 'Esconde o conteúdo numa setinha', icon: ChevronRight, keywords: ['toggle', 'recolher', 'expandir', 'details'],
    run: (e, r) => chain(e, r).setDetails().run() },
  { group: 'Blocos básicos', title: 'Citação', description: 'Trecho destacado com barra', icon: Quote, keywords: ['citacao', 'quote'],
    run: (e, r) => chain(e, r).toggleBlockquote().run() },
  { group: 'Caixas de destaque', title: 'Destaque (ideia)', description: 'Caixa amarela com 💡', icon: Lightbulb, keywords: ['callout', 'destaque', 'caixa', 'ideia', 'nota'],
    run: (e, r) => chain(e, r).setCallout({ color: 'yellow' }).run() },
  { group: 'Caixas de destaque', title: 'Informação', description: 'Caixa azul com ℹ️', icon: Info, keywords: ['callout', 'info', 'caixa', 'azul'],
    run: (e, r) => chain(e, r).setCallout({ color: 'blue' }).run() },
  { group: 'Caixas de destaque', title: 'Atenção', description: 'Caixa vermelha com ⚠️', icon: AlertTriangle, keywords: ['callout', 'aviso', 'atencao', 'alerta', 'caixa'],
    run: (e, r) => chain(e, r).setCallout({ color: 'red' }).run() },
  { group: 'Caixas de destaque', title: 'Concluído', description: 'Caixa verde com ✅', icon: CheckCircle2, keywords: ['callout', 'ok', 'sucesso', 'feito', 'caixa'],
    run: (e, r) => chain(e, r).setCallout({ color: 'green' }).run() },
  { group: 'Inserir', title: 'Tabela', description: 'Tabela 3 × 3 com cabeçalho', icon: Table, keywords: ['tabela', 'table', 'planilha', 'grade'],
    run: (e, r) => chain(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { group: 'Inserir', title: 'Bloco de código', description: 'Texto em fonte fixa', icon: Code2, keywords: ['codigo', 'code'],
    run: (e, r) => chain(e, r).toggleCodeBlock().run() },
  { group: 'Inserir', title: 'Divisor', description: 'Linha separando seções', icon: Minus, keywords: ['divisor', 'linha', 'hr', 'separador'],
    run: (e, r) => chain(e, r).setHorizontalRule().run() },
  { group: 'Inserir', title: 'Data de hoje', description: 'Escreve a data atual', icon: CalendarDays, keywords: ['data', 'hoje', 'dia'],
    run: (e, r) => chain(e, r).insertContent(new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) + ' ').run() },
]

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function filterBlocks(query: string) {
  const q = norm(query.trim())
  if (!q) return BLOCKS
  return BLOCKS.filter(b => norm(b.title).includes(q) || b.keywords.some(k => k.includes(q)))
}

type ListHandle = { onKeyDown: (p: SuggestionKeyDownProps) => boolean }

const SlashList = forwardRef<ListHandle, SuggestionProps<BlockItem>>(function SlashList(props, ref) {
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => setIndex(0), [props.items])
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const pick = (i: number) => {
    const item = props.items[i]
    if (item) props.command(item)
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (!props.items.length) return false
      if (event.key === 'ArrowDown') { setIndex(i => (i + 1) % props.items.length); return true }
      if (event.key === 'ArrowUp') { setIndex(i => (i - 1 + props.items.length) % props.items.length); return true }
      if (event.key === 'Enter' || event.key === 'Tab') { pick(index); return true }
      return false
    },
  }))

  if (!props.items.length) {
    return <div className="w-72 bg-white border border-gray-200 rounded-lg shadow-xl px-3 py-2 text-sm text-gray-400">Nenhum bloco encontrado</div>
  }

  let lastGroup = ''
  return (
    <div ref={listRef} className="w-72 max-h-80 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-xl py-1">
      {props.items.map((item, i) => {
        const header = item.group !== lastGroup ? item.group : null
        lastGroup = item.group
        const Icon = item.icon
        return (
          <div key={item.title}>
            {header && <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{header}</p>}
            <button
              type="button"
              data-idx={i}
              onMouseEnter={() => setIndex(i)}
              onMouseDown={e => { e.preventDefault(); pick(i) }}
              className={cn('w-full flex items-center gap-3 px-3 py-1.5 text-left', i === index ? 'bg-gray-100' : 'hover:bg-gray-50')}
            >
              <span className="w-9 h-9 shrink-0 rounded-md border border-gray-200 bg-white flex items-center justify-center">
                <Icon className="w-4 h-4 text-gray-600" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm text-gray-800">{item.title}</span>
                <span className="block text-xs text-gray-400 truncate">{item.description}</span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
})

function place(el: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return
  el.style.position = 'fixed'
  el.style.zIndex = '60'
  const h = el.offsetHeight || 320
  const below = rect.bottom + 6
  const top = below + h > window.innerHeight - 8 ? Math.max(8, rect.top - h - 6) : below
  el.style.top = `${top}px`
  el.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`
}

export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addProseMirrorPlugins() {
    return [
      Suggestion<BlockItem>({
        editor: this.editor,
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        // não abre dentro de bloco de código
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          return $from.parent.type.name !== 'codeBlock'
        },
        items: ({ query }) => filterBlocks(query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let comp: ReactRenderer<ListHandle, SuggestionProps<BlockItem>> | null = null
          return {
            onStart: props => {
              comp = new ReactRenderer(SlashList, { props, editor: props.editor })
              document.body.appendChild(comp.element)
              requestAnimationFrame(() => comp && place(comp.element as HTMLElement, props.clientRect?.()))
            },
            onUpdate: props => {
              comp?.updateProps(props)
              requestAnimationFrame(() => comp && place(comp.element as HTMLElement, props.clientRect?.()))
            },
            onKeyDown: props => {
              if (props.event.key === 'Escape') { comp?.destroy(); comp?.element.remove(); comp = null; return true }
              return comp?.ref?.onKeyDown(props) ?? false
            },
            onExit: () => {
              comp?.destroy()
              comp?.element.remove()
              comp = null
            },
          }
        },
      }),
    ]
  },
})
