// Mensagem de link de pagamento no padrão da loja (formatação do WhatsApp:
// "> " vira a barra lateral, *negrito* e `texto` vira a fonte de máquina).
export function paymentLinkMessage(input: { client: string; amount: string; link: string; installments?: number; interestFree?: boolean }): string {
  const times = input.installments ?? 0
  const terms = times > 1 ? ` em até ${times}x${input.interestFree ? ' sem juros' : ''}` : ''
  return [
    '> *Cliente:*',
    input.client.trim(),
    '',
    '> *Valor:*',
    input.amount + terms,
    '',
    input.link.trim(),
    '',
    '`Luknos Iluminação`',
    '`A luz do futuro brilha aqui ✨`',
  ].join('\n')
}

// Aceita o link colado com ou sem "https://"; devolve null se não parecer um endereço.
export function normalizePaymentLink(raw: string): string | null {
  const s = raw.trim()
  if (!s || /\s/.test(s)) return null
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try {
    return new URL(url).hostname.includes('.') ? url : null
  } catch {
    return null
  }
}
