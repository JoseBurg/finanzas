import { createClient } from '@supabase/supabase-js'
import type { Finance } from './model'
import { createDemo } from './demo'
import { emptyFinance } from './model'

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key) : undefined

const storageKey = 'pulso-financiero-v1'
export const loadDemo = (): Finance => {
  try {
    const value = localStorage.getItem(storageKey)
    if (value) return JSON.parse(value) as Finance
  } catch {
    // A browser may deny storage access or contain a damaged demo.
  }
  return createDemo()
}
export const saveDemo = (data: Finance) => localStorage.setItem(storageKey, JSON.stringify(data))

export async function loadCloud(): Promise<{ data: Finance; version: number }> {
  if (!supabase) throw new Error('Supabase no está configurado.')
  const { data, error } = await supabase.rpc('pulso_load')
  if (error) throw error
  return data.version === 0 ? { data: emptyFinance(), version: 0 } : data
}

export async function saveCloud(data: Finance, version: number): Promise<number> {
  if (!supabase) throw new Error('Supabase no está configurado.')
  const result = await supabase.rpc('pulso_save', { expected: version, snapshot: data })
  if (result.error?.code === '40001') {
    throw new Error('Hay cambios de otra sesión. Pulsa Actualizar datos y vuelve a guardar.')
  }
  if (result.error) throw result.error
  return result.data as number
}
