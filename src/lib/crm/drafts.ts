// Rascunho por conversa do CRM, guardado no navegador. Também é por aqui que outras
// telas deixam um texto pronto na caixa de mensagem (ex.: pedido de avaliação).
const DRAFTS_KEY = 'crm-drafts'

function readDrafts(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}') ?? {} } catch { return {} }
}

export function readDraft(convId: string): string {
  return readDrafts()[convId] ?? ''
}

export function writeDraft(convId: string, text: string) {
  try {
    const all = readDrafts()
    if (text.trim()) all[convId] = text
    else delete all[convId]
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(all))
  } catch { /* sem armazenamento: segue sem rascunho */ }
}
