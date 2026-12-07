'use server'

// Busca de produtos do catálogo dos fornecedores (com foto) pra ligar a um item do lab.
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export interface ProdutoCatalogo { source: string; ref: string; nome: string; foto: string | null; modelo?: string | null; url?: string | null }

export async function buscarProdutosCatalogo(q: string): Promise<{ rows?: ProdutoCatalogo[]; error?: string }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const termos = q.trim().toLowerCase().split(/\s+/).filter(t => t.length >= 2).slice(0, 5).map(t => t.replace(/[%,()]/g, ''))
  if (!termos.length) return { rows: [] }
  let qb = createAdminClient().from('supplier_catalog_products').select('source, ref, name, image_url, model, product_url').not('image_url', 'is', null)
  for (const t of termos) qb = qb.or(`name.ilike.%${t}%,ref.ilike.%${t}%,model.ilike.%${t}%,line.ilike.%${t}%`)
  const { data, error } = await qb.order('name').limit(36)
  if (error) return { error: error.message }
  return { rows: (data ?? []).map(r => ({ source: r.source, ref: r.ref, nome: r.name, foto: r.image_url, modelo: r.model, url: r.product_url })) }
}
