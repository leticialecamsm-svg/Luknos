import { describe, expect, it } from 'vitest'
import { normalizePaymentLink, paymentLinkMessage } from './crm-payment-link'

describe('link de pagamento', () => {
  it('monta a mensagem no padrão da loja', () => {
    expect(paymentLinkMessage({ client: ' Maria Clara ', amount: 'R$ 306,04', link: 'https://cielolink.com.br/4j8yYnB' })).toBe(
      '> *Cliente:*\nMaria Clara\n\n> *Valor:*\nR$ 306,04\n\nhttps://cielolink.com.br/4j8yYnB\n\n`Luknos Iluminação`\n`A luz do futuro brilha aqui ✨`',
    )
  })
  it('completa o https e recusa o que não é link', () => {
    expect(normalizePaymentLink('cielolink.com.br/abc')).toBe('https://cielolink.com.br/abc')
    expect(normalizePaymentLink('oi tudo bem')).toBeNull()
    expect(normalizePaymentLink('abc')).toBeNull()
  })
})
