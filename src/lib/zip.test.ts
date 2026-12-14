import { describe, it, expect } from 'vitest'
import { zipSync, unzipSync } from 'fflate'
import { buildAsciiTree, cleanZipBytes, parseGitignore, shouldSkipPath } from './zip'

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
    expect(res.usedGitignore).toBe(false)
    expect(res.keptPaths).toEqual(['my-app/package.json', 'my-app/src/index.ts'])
    expect(res.removedCount).toBe(5)

    const outFiles = unzipSync(res.zipBytes)
    expect(Object.keys(outFiles)).toEqual(['my-app/package.json', 'my-app/src/index.ts'])
    const indexText = dec.decode(outFiles['my-app/src/index.ts'])
    expect(indexText).not.toContain('sk-1234567890abcdefghij')
    expect(indexText).toContain('[SECRET]')
    expect(res.textBundle).toContain('// === my-app/src/index.ts ===')
    expect(res.textBundle).toContain('// === my-app/package.json ===')
  })

  it('parses root .gitignore rules including wrapper folders, wildcards, and globs', () => {
    const rules = parseGitignore('# comment\n\nlogs/\n/root-only.txt\n*.tmp\n**/generated/**\n')
    expect(rules.length).toBe(4)

    const raw = zipSync({
      'repo-main/.gitignore': enc.encode('# ignore rules\nlogs/\n/root-only.txt\n*.tmp\n**/generated/**\n'),
      'repo-main/src/main.ts': enc.encode('export const ok = true'),
      'repo-main/src/root-only.txt': enc.encode('keep me because anchored to root'),
      'repo-main/root-only.txt': enc.encode('strip me'),
      'repo-main/logs/debug.log': enc.encode('noise'),
      'repo-main/src/cache.tmp': enc.encode('temp'),
      'repo-main/src/generated/types.ts': enc.encode('generated'),
    })

    const res = cleanZipBytes(raw, { skipLockfiles: true, maskSecrets: true })
    expect(res.usedGitignore).toBe(true)
    expect(res.keptPaths).toEqual([
      'repo-main/.gitignore',
      'repo-main/src/main.ts',
      'repo-main/src/root-only.txt',
    ])
    expect(res.removedCount).toBe(4)
  })

  it('prepends a deterministic ASCII directory tree to textBundle', () => {
    const tree = buildAsciiTree(['app/src/b.ts', 'app/src/a.ts', 'app/README.md'])
    expect(tree).toBe([
      '└── app/',
      '    ├── src/',
      '    │   ├── a.ts',
      '    │   └── b.ts',
      '    └── README.md',
    ].join('\n'))

    const raw = zipSync({
      'app/src/b.ts': enc.encode('export const b = 2'),
      'app/src/a.ts': enc.encode('export const a = 1'),
      'app/README.md': enc.encode('# App'),
      'app/ignored.tmp': enc.encode('junk'),
      'app/.gitignore': enc.encode('*.tmp\n'),
    })
    const res = cleanZipBytes(raw, { skipLockfiles: true, maskSecrets: true })
    expect(res.textBundle.startsWith('└── app/\n    ├── src/\n')).toBe(true)
    expect(res.textBundle).not.toContain('ignored.tmp')
  })
})
