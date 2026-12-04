/**
 * Build identity injected by scripts/build-client.ts (Bun `define`).
 * Falls back to 'dev' when the module runs outside that bundler (bun test,
 * typecheck), so URL stamping stays well-formed everywhere.
 */
declare const __BUILD_ID__: string | undefined;

export const BUILD_ID: string =
  typeof __BUILD_ID__ !== 'undefined' && __BUILD_ID__ ? __BUILD_ID__ : 'dev';

/** Appends the build-id cache-buster to a stable-named asset URL. */
export function bust(url: string): string {
  return `${url}?v=${BUILD_ID}`;
}
