import { Node, mergeAttributes } from '@tiptap/core'

// Caixa de destaque (callout) no estilo Notion: emoji + fundo colorido.
// O emoji é desenhado por CSS (::before com attr(data-emoji)), então o
// conteúdo continua sendo texto normal e editável.

export const CALLOUT_COLORS = {
  yellow: { label: 'Amarelo', emoji: '💡' },
  blue: { label: 'Azul', emoji: 'ℹ️' },
  green: { label: 'Verde', emoji: '✅' },
  red: { label: 'Vermelho', emoji: '⚠️' },
  purple: { label: 'Roxo', emoji: '📌' },
  gray: { label: 'Cinza', emoji: '💬' },
} as const
export type CalloutColor = keyof typeof CALLOUT_COLORS

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { color?: CalloutColor; emoji?: string }) => ReturnType
      updateCallout: (attrs: { color?: CalloutColor; emoji?: string }) => ReturnType
      unsetCallout: () => ReturnType
    }
  }
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      color: {
        default: 'yellow',
        parseHTML: el => el.getAttribute('data-color') || 'yellow',
        renderHTML: attrs => ({ 'data-color': attrs.color }),
      },
      emoji: {
        default: '💡',
        parseHTML: el => el.getAttribute('data-emoji') || '💡',
        renderHTML: attrs => ({ 'data-emoji': attrs.emoji }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'callout' }), 0]
  },

  addCommands() {
    return {
      setCallout: attrs => ({ commands }) => {
        const color = attrs?.color ?? 'yellow'
        return commands.wrapIn(this.name, { color, emoji: attrs?.emoji ?? CALLOUT_COLORS[color].emoji })
      },
      updateCallout: attrs => ({ commands }) => {
        const next: Record<string, string> = { ...attrs }
        if (attrs.color && !attrs.emoji) next.emoji = CALLOUT_COLORS[attrs.color].emoji
        return commands.updateAttributes(this.name, next)
      },
      unsetCallout: () => ({ commands }) => commands.lift(this.name),
    }
  },

  addKeyboardShortcuts() {
    return {
      // Backspace no começo de uma caixa vazia desfaz a caixa
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parentOffset !== 0) return false
        for (let d = $from.depth; d > 0; d--) {
          const node = $from.node(d)
          if (node.type.name === this.name) {
            if (node.textContent.length === 0) return editor.commands.lift(this.name)
            return false
          }
        }
        return false
      },
    }
  },
})
