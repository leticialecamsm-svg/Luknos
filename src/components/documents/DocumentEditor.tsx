'use client'

import { useEditor, EditorContent } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table'
import { Details, DetailsSummary, DetailsContent } from '@tiptap/extension-details'
import { CellSelection } from '@tiptap/pm/tables'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, Code,
  List, ListOrdered, ListChecks, ListCollapse, Quote,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  Highlighter, Link2, Link2Off, Undo, Redo,
  ChevronDown, X, Baseline, Plus, Subscript as SubIcon, Superscript as SupIcon,
  Trash2, Rows3, Columns3, TableCellsMerge, TableCellsSplit, PanelTop, Eraser,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { Callout, CALLOUT_COLORS, type CalloutColor } from './editor/Callout'
import { SlashCommand, BLOCKS } from './editor/SlashCommand'

// ── Peças da barra ──────────────────────────────────────────────────────────

function ToolbarButton({
  onClick, active, disabled, title, children, className,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onMouseDown={e => { e.preventDefault(); if (!disabled) onClick() }}
      disabled={disabled}
      title={title}
      className={cn(
        'p-1.5 rounded-md text-sm transition-colors',
        active ? 'bg-brand-100 text-brand-700' : 'text-gray-600 hover:bg-gray-100',
        disabled && 'opacity-40 cursor-not-allowed',
        className,
      )}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <div className="w-px h-5 bg-gray-200 mx-0.5" />
}

function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  return { open, setOpen, ref }
}

/** Botão com menu suspenso (Tipo de bloco, Alinhamento, Inserir). */
function Dropdown({
  label, title, children, width = 'w-56', align = 'left',
}: {
  label: React.ReactNode
  title: string
  children: (close: () => void) => React.ReactNode
  width?: string
  align?: 'left' | 'right'
}) {
  const { open, setOpen, ref } = usePopover()
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={title}
        onMouseDown={e => { e.preventDefault(); setOpen(o => !o) }}
        className={cn('flex items-center gap-1 px-2 py-1.5 rounded-md text-[13px] transition-colors',
          open ? 'bg-gray-200 text-gray-800' : 'text-gray-600 hover:bg-gray-100')}
      >
        {label}
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>
      {open && (
        <div className={cn('absolute top-full mt-1 z-40 bg-white border border-gray-200 rounded-lg shadow-lg py-1', width, align === 'right' ? 'right-0' : 'left-0')}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

function MenuRow({
  icon: Icon, label, hint, active, onClick,
}: {
  icon?: React.ComponentType<{ className?: string }>
  label: string
  hint?: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onMouseDown={e => { e.preventDefault(); onClick() }}
      className={cn('w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[13px] hover:bg-gray-100', active ? 'text-brand-700 font-medium' : 'text-gray-700')}
    >
      {Icon && <Icon className="w-4 h-4 shrink-0 text-gray-500" />}
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
    </button>
  )
}

// ── Cores (texto e destaque) ────────────────────────────────────────────────

const HIGHLIGHT_COLORS = [
  { name: 'Amarelo', color: '#fef08a' },
  { name: 'Verde', color: '#bbf7d0' },
  { name: 'Azul', color: '#bfdbfe' },
  { name: 'Rosa', color: '#fbcfe8' },
  { name: 'Lilás', color: '#ddd6fe' },
  { name: 'Laranja', color: '#fed7aa' },
  { name: 'Vermelho', color: '#fecaca' },
  { name: 'Cinza', color: '#e5e7eb' },
]

const TEXT_COLORS = [
  { name: 'Vermelho', color: '#dc2626' },
  { name: 'Laranja', color: '#ea580c' },
  { name: 'Dourado', color: '#b8860b' },
  { name: 'Verde', color: '#16a34a' },
  { name: 'Azul', color: '#2563eb' },
  { name: 'Roxo', color: '#7c3aed' },
  { name: 'Rosa', color: '#db2777' },
  { name: 'Cinza', color: '#6b7280' },
]

function ColorPicker({ editor, kind }: { editor: Editor; kind: 'text' | 'highlight' }) {
  const { open, setOpen, ref } = usePopover()
  const colors = kind === 'text' ? TEXT_COLORS : HIGHLIGHT_COLORS
  const [lastColor, setLastColor] = useState(colors[0].color)

  const activeColor: string | undefined = kind === 'text'
    ? (editor.getAttributes('textStyle').color || undefined)
    : editor.isActive('highlight') ? (editor.getAttributes('highlight').color ?? HIGHLIGHT_COLORS[0].color) : undefined

  const set = (c: string) => kind === 'text'
    ? editor.chain().focus().setColor(c).run()
    : editor.chain().focus().setHighlight({ color: c }).run()
  const unset = () => kind === 'text'
    ? editor.chain().focus().unsetColor().run()
    : editor.chain().focus().unsetHighlight().run()

  const Icon = kind === 'text' ? Baseline : Highlighter
  return (
    <div ref={ref} className="relative flex items-center">
      <button
        type="button"
        title={kind === 'text' ? 'Cor do texto' : 'Destaque'}
        onMouseDown={e => { e.preventDefault(); if (activeColor) unset(); else set(lastColor) }}
        className={cn('p-1.5 rounded-l-md transition-colors flex flex-col items-center gap-0.5',
          activeColor ? 'bg-brand-100 text-brand-700' : 'text-gray-600 hover:bg-gray-100')}
      >
        <Icon className="w-3.5 h-3.5" />
        <span className="block w-3.5 h-[3px] rounded-full" style={{ background: activeColor ?? lastColor }} />
      </button>
      <button
        type="button"
        title={kind === 'text' ? 'Escolher cor do texto' : 'Escolher cor do destaque'}
        onMouseDown={e => { e.preventDefault(); setOpen(o => !o) }}
        className={cn('px-0.5 py-1.5 rounded-r-md transition-colors self-stretch',
          open ? 'bg-gray-200 text-gray-700' : 'text-gray-500 hover:bg-gray-100')}
      >
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-40 bg-white border border-gray-200 rounded-lg shadow-lg p-2 w-[156px]">
          <div className="grid grid-cols-4 gap-1.5">
            {colors.map(c => (
              <button
                key={c.color}
                type="button"
                title={c.name}
                onMouseDown={e => { e.preventDefault(); setLastColor(c.color); set(c.color); setOpen(false) }}
                className={cn('w-7 h-7 rounded-md border flex items-center justify-center text-sm font-bold transition-transform hover:scale-110',
                  activeColor === c.color ? 'border-gray-700 ring-1 ring-gray-700' : 'border-gray-200')}
                style={kind === 'text' ? { color: c.color } : { background: c.color }}
              >
                {kind === 'text' ? 'A' : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); unset(); setOpen(false) }}
            className="mt-2 w-full flex items-center justify-center gap-1 text-xs text-gray-600 hover:bg-gray-100 rounded-md py-1"
          >
            <X className="w-3 h-3" /> {kind === 'text' ? 'Cor padrão' : 'Remover destaque'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Tipo de bloco ───────────────────────────────────────────────────────────

const TURN_INTO = ['Texto', 'Título 1', 'Título 2', 'Título 3', 'Lista com marcadores', 'Lista numerada', 'Lista de tarefas', 'Lista recolhível', 'Citação', 'Bloco de código']

function currentBlockLabel(editor: Editor) {
  if (editor.isActive('heading', { level: 1 })) return 'Título 1'
  if (editor.isActive('heading', { level: 2 })) return 'Título 2'
  if (editor.isActive('heading', { level: 3 })) return 'Título 3'
  if (editor.isActive('taskList')) return 'Tarefas'
  if (editor.isActive('bulletList')) return 'Lista'
  if (editor.isActive('orderedList')) return 'Lista numerada'
  if (editor.isActive('codeBlock')) return 'Código'
  if (editor.isActive('blockquote')) return 'Citação'
  return 'Texto'
}

// Precisa ser uma função fixa (fora do componente): o BubbleMenu dispara uma
// transação sempre que recebe um shouldShow novo e, com o editor
// re-renderizando a cada transação, uma função nova por render vira laço
// infinito (erro React #185 ao recolher o menu lateral).
const bubbleShouldShow = ({ editor: ed, state }: { editor: Editor; state: Editor['state'] }) =>
  !state.selection.empty && !ed.isActive('codeBlock') && !(state.selection instanceof CellSelection)

// ── Editor ──────────────────────────────────────────────────────────────────

export function DocumentEditor({
  content,
  onChange,
  placeholder = 'Escreva algo, ou digite / para ver os comandos…',
  editable = true,
}: {
  content?: any
  onChange?: (json: any) => void
  placeholder?: string
  editable?: boolean
}) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      TextStyle,
      Color,
      Subscript,
      Superscript,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Details.configure({ persist: true, HTMLAttributes: { class: 'details' } }),
      DetailsSummary,
      DetailsContent,
      Callout,
      SlashCommand,
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node, editor: ed }) => {
          if (node.type.name === 'heading') return `Título ${node.attrs.level}`
          if (node.type.name === 'detailsSummary') return 'Título da lista recolhível'
          if (node.type.name === 'paragraph' && ed.isEmpty) return placeholder
          if (node.type.name === 'paragraph') return 'Digite / para comandos'
          return ''
        },
      }),
    ],
    content: content ?? null,
    editable,
    onUpdate: ({ editor }) => {
      onChange?.(editor.getJSON())
    },
    editorProps: {
      attributes: {
        class: 'tiptap-content notion focus:outline-none min-h-[300px] py-2',
      },
    },
  })

  const setLink = useCallback(() => {
    if (!editor) return
    const prev = editor.getAttributes('link').href
    const url = window.prompt('URL do link', prev ?? 'https://')
    if (url === null) return
    if (url === '') { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }, [editor])

  if (!editor) return null

  if (!editable) {
    return (
      <div className="tiptap-content notion">
        <EditorContent editor={editor} />
      </div>
    )
  }

  const inTable = editor.isActive('table')
  const inCallout = editor.isActive('callout')
  const calloutColor = editor.getAttributes('callout').color as CalloutColor | undefined
  const runBlock = (title: string) => BLOCKS.find(b => b.title === title)?.run(editor)

  return (
    <div>
      {/* Barra de ferramentas (fixa ao rolar) */}
      <div className="sticky top-11 z-20 -mx-2 mb-3 rounded-lg border border-gray-200 bg-white/95 backdrop-blur shadow-sm">
        <div className="flex flex-wrap items-center gap-0.5 px-2 py-1">
          <ToolbarButton onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Desfazer (⌘Z)">
            <Undo className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Refazer (⌘⇧Z)">
            <Redo className="w-3.5 h-3.5" />
          </ToolbarButton>
          <Divider />

          <Dropdown title="Tipo de bloco" label={<span className="w-[84px] text-left truncate">{currentBlockLabel(editor)}</span>}>
            {close => TURN_INTO.map(t => {
              const b = BLOCKS.find(x => x.title === t)!
              return <MenuRow key={t} icon={b.icon} label={t} onClick={() => { runBlock(t); close() }} />
            })}
          </Dropdown>
          <Divider />

          <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Negrito (⌘B)">
            <Bold className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Itálico (⌘I)">
            <Italic className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Sublinhado (⌘U)">
            <UnderlineIcon className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Tachado">
            <Strikethrough className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="Código em linha">
            <Code className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ColorPicker editor={editor} kind="text" />
          <ColorPicker editor={editor} kind="highlight" />
          <Divider />

          <ToolbarButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Lista com marcadores">
            <List className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Lista numerada">
            <ListOrdered className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive('taskList')} title="Lista de tarefas">
            <ListChecks className="w-3.5 h-3.5" />
          </ToolbarButton>
          <ToolbarButton onClick={() => editor.chain().focus().setDetails().run()} active={editor.isActive('details')} title="Lista recolhível">
            <ListCollapse className="w-3.5 h-3.5" />
          </ToolbarButton>
          <Divider />

          <Dropdown
            title="Alinhamento"
            width="w-44"
            label={editor.isActive({ textAlign: 'center' }) ? <AlignCenter className="w-3.5 h-3.5" />
              : editor.isActive({ textAlign: 'right' }) ? <AlignRight className="w-3.5 h-3.5" />
              : editor.isActive({ textAlign: 'justify' }) ? <AlignJustify className="w-3.5 h-3.5" />
              : <AlignLeft className="w-3.5 h-3.5" />}
          >
            {close => (
              <>
                <MenuRow icon={AlignLeft} label="Esquerda" onClick={() => { editor.chain().focus().setTextAlign('left').run(); close() }} />
                <MenuRow icon={AlignCenter} label="Centro" onClick={() => { editor.chain().focus().setTextAlign('center').run(); close() }} />
                <MenuRow icon={AlignRight} label="Direita" onClick={() => { editor.chain().focus().setTextAlign('right').run(); close() }} />
                <MenuRow icon={AlignJustify} label="Justificado" onClick={() => { editor.chain().focus().setTextAlign('justify').run(); close() }} />
              </>
            )}
          </Dropdown>
          <ToolbarButton onClick={setLink} active={editor.isActive('link')} title="Inserir link (⌘K)">
            <Link2 className="w-3.5 h-3.5" />
          </ToolbarButton>
          {editor.isActive('link') && (
            <ToolbarButton onClick={() => editor.chain().focus().unsetLink().run()} title="Remover link">
              <Link2Off className="w-3.5 h-3.5" />
            </ToolbarButton>
          )}
          <ToolbarButton onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title="Limpar formatação">
            <Eraser className="w-3.5 h-3.5" />
          </ToolbarButton>
          <Divider />

          <Dropdown title="Inserir bloco" width="w-64" label={<><Plus className="w-3.5 h-3.5" /> Inserir</>}>
            {close => BLOCKS.filter(b => ['Caixas de destaque', 'Inserir'].includes(b.group) || b.title === 'Citação').map(b => (
              <MenuRow key={b.title} icon={b.icon} label={b.title} hint={b.group === 'Caixas de destaque' ? 'caixa' : undefined}
                onClick={() => { b.run(editor); close() }} />
            ))}
          </Dropdown>
        </div>

        {/* Linha extra quando o cursor está numa tabela ou caixa */}
        {(inTable || inCallout) && (
          <div className="flex flex-wrap items-center gap-0.5 px-2 py-1 border-t border-gray-100 bg-gray-50/70 rounded-b-lg text-[12px] text-gray-500">
            {inTable && (
              <>
                <span className="px-1 font-medium">Tabela:</span>
                <ToolbarButton onClick={() => editor.chain().focus().addRowAfter().run()} title="Adicionar linha abaixo"><span className="flex items-center gap-1"><Rows3 className="w-3.5 h-3.5" />+ linha</span></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().addColumnAfter().run()} title="Adicionar coluna à direita"><span className="flex items-center gap-1"><Columns3 className="w-3.5 h-3.5" />+ coluna</span></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().deleteRow().run()} title="Excluir linha"><span className="flex items-center gap-1"><Rows3 className="w-3.5 h-3.5" />− linha</span></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().deleteColumn().run()} title="Excluir coluna"><span className="flex items-center gap-1"><Columns3 className="w-3.5 h-3.5" />− coluna</span></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().toggleHeaderRow().run()} title="Ligar/desligar linha de cabeçalho"><PanelTop className="w-3.5 h-3.5" /></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().mergeCells().run()} disabled={!editor.can().mergeCells()} title="Juntar células selecionadas"><TableCellsMerge className="w-3.5 h-3.5" /></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().splitCell().run()} disabled={!editor.can().splitCell()} title="Separar célula"><TableCellsSplit className="w-3.5 h-3.5" /></ToolbarButton>
                <ToolbarButton onClick={() => editor.chain().focus().deleteTable().run()} title="Excluir tabela" className="hover:!bg-red-50 hover:!text-red-600"><Trash2 className="w-3.5 h-3.5" /></ToolbarButton>
              </>
            )}
            {inCallout && (
              <>
                {inTable && <Divider />}
                <span className="px-1 font-medium">Caixa:</span>
                {(Object.keys(CALLOUT_COLORS) as CalloutColor[]).map(c => (
                  <button key={c} type="button" title={CALLOUT_COLORS[c].label}
                    onMouseDown={e => { e.preventDefault(); editor.chain().focus().updateCallout({ color: c }).run() }}
                    className={cn('callout-swatch w-6 h-6 rounded-md border text-[12px] leading-none', calloutColor === c ? 'border-gray-700' : 'border-transparent')}
                    data-color={c}>
                    {CALLOUT_COLORS[c].emoji}
                  </button>
                ))}
                <ToolbarButton onClick={() => editor.chain().focus().unsetCallout().run()} title="Tirar da caixa"><X className="w-3.5 h-3.5" /></ToolbarButton>
              </>
            )}
          </div>
        )}
      </div>

      {/* Menu que aparece ao selecionar texto */}
      <BubbleMenu
        editor={editor}
        shouldShow={bubbleShouldShow}
        className="flex items-center gap-0.5 rounded-lg border border-gray-200 bg-white shadow-lg px-1 py-0.5"
      >
        <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Negrito"><Bold className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Itálico"><Italic className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Sublinhado"><UnderlineIcon className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Tachado"><Strikethrough className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="Código"><Code className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleSubscript().run()} active={editor.isActive('subscript')} title="Subscrito"><SubIcon className="w-3.5 h-3.5" /></ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleSuperscript().run()} active={editor.isActive('superscript')} title="Sobrescrito"><SupIcon className="w-3.5 h-3.5" /></ToolbarButton>
        <Divider />
        <ColorPicker editor={editor} kind="text" />
        <ColorPicker editor={editor} kind="highlight" />
        <Divider />
        <ToolbarButton onClick={setLink} active={editor.isActive('link')} title="Link"><Link2 className="w-3.5 h-3.5" /></ToolbarButton>
      </BubbleMenu>

      <EditorContent editor={editor} />
    </div>
  )
}
