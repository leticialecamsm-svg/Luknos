'use client'

import { useEffect, useState } from 'react'
import { CreditCard, X } from 'lucide-react'
import { formatCents, parseBRLToCents } from '@/lib/crm-money'
import { normalizePaymentLink, paymentLinkMessage } from '@/lib/crm-payment-link'
import { WaText } from './WaText'

// Cola o link, preenche cliente e valor, confere a prévia e a mensagem vai para o campo de texto
// (de onde a pessoa envia ou agenda).
export function PaymentLinkModal({ defaultClient, onClose, onInsert }: { defaultClient: string; onClose: () => void; onInsert: (message: string) => void }) {
  const [link, setLink] = useState('')
  const [client, setClient] = useState(defaultClient)
  const [value, setValue] = useState('')
  const [installments, setInstallments] = useState(1)
  const [interestFree, setInterestFree] = useState(true)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const url = normalizePaymentLink(link)
  const cents = parseBRLToCents(value)
  const amount = typeof cents === 'number' && cents > 0 ? formatCents(cents) : null
  const message = url && amount && client.trim() ? paymentLinkMessage({ client, amount, link: url, installments, interestFree }) : null
  const field = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-300'

  return (
    <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Link de pagamento"
        onSubmit={(e) => { e.preventDefault(); if (message) onInsert(message) }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="flex items-center gap-2 font-semibold text-gray-900"><CreditCard className="w-5 h-5 text-emerald-600" />Link de pagamento</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Link</label>
        <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Cole aqui o link (Cielo…)" className={field} />
        {link.trim() && !url && <p className="text-xs text-red-600 mt-1">Esse link não parece válido.</p>}
        <div className="mt-3">
          <label className="block text-xs font-medium text-gray-600 mb-1">Cliente</label>
          <input value={client} onChange={(e) => setClient(e.target.value)} className={field} />
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Valor</label>
            <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="306,04" className={field} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Parcelas</label>
            <select value={installments} onChange={(e) => setInstallments(Number(e.target.value))} className={field}>
              <option value={1}>Não se aplica</option>
              {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>Até {n}x</option>)}
            </select>
          </div>
        </div>
        {installments > 1 && (
          <label className="flex items-center gap-2 mt-2 text-xs text-gray-600">
            <input type="checkbox" checked={interestFree} onChange={(e) => setInterestFree(e.target.checked)} />
            Sem juros
          </label>
        )}
        {value.trim() && !amount && <p className="text-xs text-red-600 mt-1">Valor inválido. Ex.: 306,04</p>}
        {message && (
          <div className="mt-4 rounded-xl bg-[#D9FDD3] px-3 py-2 text-[14px] text-gray-900">
            <WaText text={message} />
          </div>
        )}
        <button type="submit" disabled={!message} className="mt-4 w-full rounded-full bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold py-2.5 disabled:opacity-40">
          Colocar no campo de mensagem
        </button>
      </form>
    </div>
  )
}
