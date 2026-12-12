/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import schema from '../convex/schema'

const modules = import.meta.glob([
  '../convex/**/*.ts',
  '!../convex/**/*.test.ts',
])

export function createBackendTest() {
  return convexTest(schema, modules)
}

export function assertNoSecretFields(obj: unknown): void {
  const serialized = JSON.stringify(obj)
  for (const forbidden of [
    'passcodeHash',
    'passcodeSalt',
    'failedPinAttempts',
    'pinLockedUntil',
    'tokenHash',
  ]) {
    if (serialized.includes(forbidden)) {
      throw new Error(`Sensitive field "${forbidden}" leaked in payload`)
    }
  }
}
