import { CONTACT_TYPE_LABEL } from '@/lib/crm-panel'
import { getContactTypeLabel } from '@/types'
import { cn } from '@/lib/utils'

// Etiqueta do que o contato é (cliente, arquiteto…).
export function ContactTypeTag({ type }: { type?: string | null }) {
  if (!type) return null
  const label = type === 'other' ? 'Sem categoria' : CONTACT_TYPE_LABEL[type] ?? getContactTypeLabel(type) ?? type
  return (
    <span className={cn(
      'shrink-0 text-[10px] font-semibold leading-none px-1.5 py-[3px] rounded border',
      type === 'client' ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
        : type === 'other' ? 'bg-gray-50 text-gray-500 border-gray-200'
        : 'bg-violet-100 text-violet-800 border-violet-200',
    )}>
      {label}
    </span>
  )
}
