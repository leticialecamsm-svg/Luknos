import { env } from './env.ts'

// Chamada à Evolution API (mesma base e chave do restante do CRM).
export async function evolutionFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = `${env.evolutionUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
  return await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: env.evolutionKey,
      ...(init.headers ?? {}),
    },
  })
}
