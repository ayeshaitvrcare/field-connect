import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useToast } from '../ui'
import { from, rpc, run } from './supabase'

export const useRpc = <T = any>(fn: string, args: object = {}, opts: { every?: number; enabled?: boolean } = {}) =>
  useQuery<T>({ queryKey: [fn, args], queryFn: () => rpc<T>(fn, args), refetchInterval: opts.every, enabled: opts.enabled, placeholderData: (p: any) => p })

export const useTable = <T = any>(table: string, select = '*', order = 'name') =>
  useQuery<T[]>({ queryKey: [table, select, order], queryFn: () => run<T[]>(from(table).select(select).order(order).limit(5000)) })

/** Runs an action, refreshes everything on screen, and reports the result. */
export function useAction<A = void>(fn: (a: A) => Promise<unknown>, done?: string, after?: () => void) {
  const qc = useQueryClient(), toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { if (done) toast(done); after?.(); return qc.invalidateQueries() },
    onError: (e: Error) => toast(e.message, 'error'),
  })
}
