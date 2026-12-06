import type { ReturnStatus } from '@prisma/client';

/**
 * Returns still moving through the operational workflow. Only these statuses
 * prevent opening a second return request for the same order.
 */
export const OPEN_RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'RETURNING',
  'RETURNED',
  'RECEIVED',
  'REFUNDING',
] as const satisfies readonly ReturnStatus[];

/**
 * Every return except an explicitly rejected/cancelled one remains effective:
 * it consumes returnable quantity and prevents normal order completion.
 */
export const EFFECTIVE_RETURN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'RETURNING',
  'RETURNED',
  'REFUNDED',
  'RECEIVED',
  'REFUNDING',
  'COMPLETED',
] as const satisfies readonly ReturnStatus[];

export const NON_EFFECTIVE_RETURN_STATUSES = [
  'REJECTED',
  'CANCELLED',
] as const satisfies readonly ReturnStatus[];

export function isOpenReturnStatus(status: string): boolean {
  return (OPEN_RETURN_STATUSES as readonly string[]).includes(status);
}

export function isEffectiveReturnStatus(status: string): boolean {
  return !(
    NON_EFFECTIVE_RETURN_STATUSES as readonly string[]
  ).includes(status);
}
