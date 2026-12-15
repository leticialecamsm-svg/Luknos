export function requireEnv(name: string): string { const v = Deno.env.get(name); if (!v) throw new Error(`Variavel de ambiente ausente: ${name}`); return v }
export const env = {
  get supabaseUrl() { return requireEnv('SUPABASE_URL') },
  get serviceRoleKey() { return requireEnv('SUPABASE_SERVICE_ROLE_KEY') },
  get evolutionUrl() { return requireEnv('EVOLUTION_API_URL') },
  get evolutionKey() { return requireEnv('EVOLUTION_API_KEY') },
}
