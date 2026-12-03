'use client'

import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough,
  List, ListOrdered, ListChecks, Quote,
  AlignLeft, AlignCenter, AlignRight,
  Heading1, Heading2, Heading3,
  Highlighter, Link2, Link2Off, Undo, Redo,
  Minus, ChevronDown, X, Baseline,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'

function ToolbarButton({
  onClick, active, disabled, title, children,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  title?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onMouseDown={e => { e.preventDefault(); onClick() }}
      disabled={disabled}
      title={title}
      className={cn(
        'p-1.5 rounded-md text-sm transition-colors',
        active ? 'bg-brand-100 text-brand-700' : 'text-gray-600 hover:bg-gray-100',
        disabled && 'opacity-40 cursor-not-allowed',
      )}
    >
      {children}
    </button>
  )
}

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

function HighlightPicker({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const [lastColor, setLastColor] = useState(HIGHLIGHT_COLORS[0].color)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const activeColor: string | undefined = editor.isActive('highlight')
    ? (editor.getAttributes('highlight').color ?? HIGHLIGHT_COLORS[0].color)
    : undefined

  const apply = (color: string) => {
    setLastColor(color)
    editor.chain().focus().setHighlight({ color }).run()
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative flex items-center">
      <button
        type="button"
        title="Destaque"
        onMouseDown={e => {
          e.preventDefault()
          if (activeColor) editor.chain().focus().unsetHighlight().run()
          else editor.chain().focus().setHighlight({ color: lastColor }).run()
        }}
        className={cn(
          'p-1.5 rounded-l-md transition-colors flex flex-col items-center gap-0.5',
          activeColor ? 'bg-brand-100 text-brand-700' : 'text-gray-600 hover:bg-gray-100',
        )}
      >
        <Highlighter className="w-3.5 h-3.5" />
        <span className="block w-3.5 h-[3px] rounded-full" style={{ background: activeColor ?? lastColor }} />
      </button>
      <button
        type="button"
        title="Escolher cor do destaque"
        onMouseDown={e => { e.preventDefault(); setOpen(o => !o) }}
        className={cn(
          'px-0.5 py-1.5 rounded-r-md transition-colors self-stretch',
          open ? 'bg-gray-200 text-gray-700' : 'text-gray-500 hover:bg-gray-100',
        )}
      >
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg p-2 w-[156px]">
          <div className="grid grid-cols-4 gap-1.5">
            {HIGHLIGHT_COLORS.map(c => (
              <button
                key={c.color}
                type="button"
                title={c.name}
                onMouseDown={e => { e.preventDefault(); apply(c.color) }}
                className={cn(
                  'w-7 h-7 rounded-md border transition-transform hover:scale-110',
                  activeColor === c.color ? 'border-gray-700 ring-1 ring-gray-700' : 'border-gray-200',
                )}
                style={{ background: c.color }}
              />
            ))}
          </div>
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); editor.chain().focus().unsetHighlight().run(); setOpen(false) }}
            className="mt-2 w-full flex items-center justify-center gap-1 text-xs text-gray-600 hover:bg-gray-100 rounded-md py-1"
          >
            <X className="w-3 h-3" /> Remover destaque
          </button>
        </div>
      )}
    </div>
  )
}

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

function TextColorPicker({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const [lastColor, setLastColor] = useState(TEXT_COLORS[0].color)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const activeColor: string | undefined = editor.getAttributes('textStyle').color || undefined

  const apply = (color: string) => {
    setLastColor(color)
    editor.chain().focus().setColor(color).run()
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative flex items-center">
      <button
        type="button"
        title="Cor do texto"
        onMouseDown={e => {
          e.preventDefault()
          if (activeColor) editor.chain().focus().unsetColor().run()
          else editor.chain().focus().setColor(lastColor).run()
        }}
        className={cn(
          'p-1.5 rounded-l-md transition-colors flex flex-col items-center gap-0.5',
          activeColor ? 'bg-brand-100 text-brand-700' : 'text-gray-600 hover:bg-gray-100',
        )}
      >
        <Baseline className="w-3.5 h-3.5" />
        <span className="block w-3.5 h-[3px] rounded-full" style={{ background: activeColor ?? lastColor }} />
      </button>
      <button
        type="button"
        title="Escolher cor do texto"
        onMouseDown={e => { e.preventDefault(); setOpen(o => !o) }}
        className={cn(
          'px-0.5 py-1.5 rounded-r-md transition-colors self-stretch',
          open ? 'bg-gray-200 text-gray-700' : 'text-gray-500 hover:bg-gray-100',
        )}
      >
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg p-2 w-[156px]">
          <div className="grid grid-cols-4 gap-1.5">
            {TEXT_COLORS.map(c => (
              <button
                key={c.color}
                type="button"
                title={c.name}
                onMouseDown={e => { e.preventDefault(); apply(c.color) }}
                className={cn(
                  'w-7 h-7 rounded-md border flex items-center justify-center text-sm font-bold transition-transform hover:scale-110',
                  activeColor === c.color ? 'border-gray-700 ring-1 ring-gray-700' : 'border-gray-200',
                )}
                style={{ color: c.color }}
              >
                A
              </button>
            ))}
          </div>
          <button
            type="button"
            onMouseDown={e => { e.preventDefault(); editor.chain().focus().unsetColor().run(); setOpen(false) }}
            className="mt-2 w-full flex items-center justify-center gap-1 text-xs text-gray-600 hover:bg-gray-100 rounded-md py-1"
          >
            <X className="w-3 h-3" /> Cor padrão
          </button>
        </div>
      )}
    </div>
  )
}

function Divider() {
  return <div className="w-px h-5 bg-gray-200 mx-0.5" />
}

export function DocumentEditor({
  content,
  onChange,
  placeholder = 'Comece a escrever...',
  editable = true,
}: {
  content?: any
  onChange?: (json: any) => void
  placeholder?: string
  editable?: boolean
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      TextStyle,
      Color,
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder }),
    ],
    content: content ?? null,
    editable,
    onUpdate: ({ editor }) => {
      onChange?.(editor.getJSON())
    },
    editorProps: {
      attributes: {
        class: 'tiptap-content focus:outline-none min-h-[200px] px-6 py-5',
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
      <div className="tiptap-content px-6 py-5">
        <EditorContent editor={editor} />
      </div>
    )
  }

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-3 py-2 border-b border-gray-100 bg-gray-50/60 sticky top-0 z-10">
        {/* Histórico */}
        <ToolbarButton onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} title="Desfazer">
          <Undo className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} title="Refazer">
          <Redo className="w-3.5 h-3.5" />
        </ToolbarButton>
        <Divider />

        {/* Headings */}
        <ToolbarButton onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title="Título 1">
          <Heading1 className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="Título 2">
          <Heading2 className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="Título 3">
          <Heading3 className="w-3.5 h-3.5" />
        </ToolbarButton>
        <Divider />

        {/* Formatação inline */}
        <ToolbarButton onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="Negrito">
          <Bold className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="Itálico">
          <Italic className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive('underline')} title="Sublinhado">
          <UnderlineIcon className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="Tachado">
          <Strikethrough className="w-3.5 h-3.5" />
        </ToolbarButton>
        <TextColorPicker editor={editor} />
        <HighlightPicker editor={editor} />
        <Divider />

        {/* Listas */}
        <ToolbarButton onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="Lista com marcadores">
          <List className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="Lista numerada">
          <ListOrdered className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive('taskList')} title="Lista de tarefas">
          <ListChecks className="w-3.5 h-3.5" />
        </ToolbarButton>
        <Divider />

        {/* Alinhamento */}
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('left').run()} active={editor.isActive({ textAlign: 'left' })} title="Esquerda">
          <AlignLeft className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('center').run()} active={editor.isActive({ textAlign: 'center' })} title="Centro">
          <AlignCenter className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setTextAlign('right').run()} active={editor.isActive({ textAlign: 'right' })} title="Direita">
          <AlignRight className="w-3.5 h-3.5" />
        </ToolbarButton>
        <Divider />

        {/* Citação e separador */}
        <ToolbarButton onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="Citação">
          <Quote className="w-3.5 h-3.5" />
        </ToolbarButton>
        <ToolbarButton onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Linha divisória">
          <Minus className="w-3.5 h-3.5" />
        </ToolbarButton>
        <Divider />

        {/* Link */}
        <ToolbarButton onClick={setLink} active={editor.isActive('link')} title="Inserir link">
          <Link2 className="w-3.5 h-3.5" />
        </ToolbarButton>
        {editor.isActive('link') && (
          <ToolbarButton onClick={() => editor.chain().focus().unsetLink().run()} title="Remover link">
            <Link2Off className="w-3.5 h-3.5" />
          </ToolbarButton>
        )}
      </div>

      <EditorContent editor={editor} />
    </div>
  )
}
