import { describe, it, expect } from 'vitest'
import { zipSync, unzipSync } from 'fflate'
import { cleanZipBytes, shouldSkipPath } from './zip'

const enc = new TextEncoder()
const dec = new TextDecoder()

describe('zip cleaner', () => {
  it('skips node_modules, .git, binaries, and lockfiles', () => {
    expect(shouldSkipPath('app/node_modules/react/index.js')).toBe(true)
    expect(shouldSkipPath('app/.git/objects/ab/cd')).toBe(true)
    expect(shouldSkipPath('app/installer.exe')).toBe(true)
    expect(shouldSkipPath('app/ubuntu.iso')).toBe(true)
    expect(shouldSkipPath('app/package-lock.json', true)).toBe(true)
    expect(shouldSkipPath('app/package-lock.json', false)).toBe(false)
    expect(shouldSkipPath('app/src/App.tsx')).toBe(false)
  })

  it('cleans zip archives and masks secrets in kept source files', () => {
    const raw = zipSync({
      'my-app/src/index.ts': enc.encode('const apiKey = "sk-1234567890abcdefghij"\nconsole.log("hi")'),
      'my-app/package.json': enc.encode('{"name":"my-app"}'),
      'my-app/package-lock.json': enc.encode('{"lockfileVersion":3}'),
      'my-app/node_modules/foo/index.js': enc.encode('module.exports = 1'),
      'my-app/dist/bundle.js': enc.encode('var a=1;'),
      'my-app/setup.exe': new Uint8Array([0, 1, 2, 3]),
      'my-app/disk.iso': new Uint8Array([4, 5, 6, 7]),
    })

    const res = cleanZipBytes(raw, { skipLockfiles: true, maskSecrets: true })
    expect(res.keptPaths).toEqual(['my-app/src/index.ts', 'my-app/package.json'])
    expect(res.removedCount).toBe(5)

    const outFiles = unzipSync(res.zipBytes)
    expect(Object.keys(outFiles)).toEqual(['my-app/src/index.ts', 'my-app/package.json'])
    const indexText = dec.decode(outFiles['my-app/src/index.ts'])
    expect(indexText).not.toContain('sk-1234567890abcdefghij')
    expect(indexText).toContain('[SECRET]')
    expect(res.textBundle).toContain('// === my-app/src/index.ts ===')
    expect(res.textBundle).toContain('// === my-app/package.json ===')
  })
})
