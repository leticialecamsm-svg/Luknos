// Salvamento rápido de documento (autosave do editor).
//
// Antes o editor salvava por server action com revalidatePath da própria
// página: cada "Salvar" esperava a fila de ações do Next e ainda re-renderizava
// o documento inteiro no servidor antes de responder. Aqui é um PATCH simples:
// grava e responde, sem re-render. O cliente pode disparar com keepalive ao
// sair da página, então a troca de documento não precisa esperar.

import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const id = params.id
  let input: Record<string, any>
  try {
    input = await req.json()
  } catch {
    return NextResponse.json({ error: 'Corpo inválido' }, { status: 400 })
  }

  const updates: Record<string, any> = { updated_by: user.id, updated_at: new Date().toISOString() }
  if (typeof input.title === 'string') updates.title = input.title
  if (input.content !== undefined) updates.content = input.content
  if ('solicitation_id' in input) updates.solicitation_id = input.solicitation_id ?? null
  if ('stage' in input) updates.stage = input.stage ?? null
  if ('icon' in input) updates.icon = input.icon ?? null
  if ('folder_id' in input) updates.folder_id = input.folder_id ?? null

  const { error } = await createAdminClient().from('documents').update(updates).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Só marca a lista como desatualizada (barato); não re-renderiza nada agora.
  revalidatePath('/documentos')
  revalidatePath(`/documentos/${id}`)
  return NextResponse.json({ ok: true, updated_at: updates.updated_at })
}
