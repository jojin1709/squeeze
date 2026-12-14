import { describe, it, expect } from 'vitest'
import { clean, summarizeLog } from './clean'
const all = { secrets: true, onlyErrors: true, merge: true }
const noise = Array.from({ length: 200 }, (_, i) => `downloading package ${i}...`).join('\n')

const samples: Record<string, string[]> = {
  npm: ["npm ERR! code MODULE_NOT_FOUND", "Error: Cannot find module 'express'", "    at Module._resolve (node:internal:1:2)", "    at server.js:3:1"],
  npmEresolve: ["ERESOLVE unable to resolve dependency tree", "Found: react@19.0.0", "Could not resolve dependency:", 'peer react@"^18.0.0" from legacy-pkg@1.0.0'],
  vite: ['✗ Build failed in 312ms', '[vite]: Rollup failed to resolve import "missing-pkg" from "src/App.tsx".', '✘ [ERROR] Expected ";" but found "const"', '    src/App.tsx:12:0:', '      12 │ const x = 1'],
  python: ['Traceback (most recent call last):', '  File "app.py", line 3, in <module>', '    run()', "KeyError: 'id'"],
  pytest: ['E       assert {"a": 1} == {"a": 2}', 'E       Differing items:', 'E       - a: 1', 'E       + a: 2', 'E       Full diff:', 'E       - {"a": 1}', 'E       + {"a": 2}', 'tests/test_app.py:12: AssertionError'],
  java: ['Exception in thread "main" java.lang.RuntimeException: boom', '    at A.main(A.java:5)', 'Caused by: java.io.IOException', '    ... 3 more'],
  rust: ['error[E0308]: mismatched types', ' --> src/main.rs:2:5', '  |', '2 |     "a"', '  |     ^^^ expected `i32`'],
  rustBacktrace: ["thread 'main' panicked at src/main.rs:5:9:", 'attempt to divide by zero', 'stack backtrace:', '   0: rust_begin_unwind', '   1: my_crate::main'],
  tsc: ['src/App.tsx:12:5 - error TS2322: Type string is not assignable to number.', '', '12     const x: number = "hello"', '       ~~~~~~~~~~~~~~~~~~~~~~~~~'],
}

describe('clean', () => {
  for (const [name, err] of Object.entries(samples))
    it(`never loses ${name} error lines`, () => {
      const r = clean(`${noise}\n${err.join('\n')}\n${noise}`, all)
      for (const line of err) expect(r.text).toContain(line)
      expect(r.linesRemoved).toBeGreaterThan(350)
    })
  it('masks secrets', () => {
    const r = clean('error password=hunter2 Bearer abcdefgh12345 postgres://u:p4ss@host AKIAABCDEFGHIJKLMNOP', all)
    for (const s of ['hunter2', 'abcdefgh12345', 'p4ss', 'AKIAABCD']) expect(r.text).not.toContain(s)
  })
  it('masks modern API keys and Token auth headers', () => {
    const r = clean(
      'error Authorization: Token mysecrettoken123 sk_live_1234567890abcdef npm_1234567890abcdefghij1234567890abcdef glpat-abcdefghijklmnop1234 Cookie: session=supersecret123',
      all
    )
    for (const s of ['mysecrettoken123', 'sk_live_1234567890abcdef', 'npm_1234567890', 'glpat-abcdef', 'supersecret123']) {
      expect(r.text).not.toContain(s)
    }
  })
  it('only merges when there is no error', () => {
    const r = clean(noise, all)
    expect(r.foundError).toBe(false)
    expect(r.text).toBe('downloading package 0...  (x200)')
  })
  it('handles 50,000 lines', () => {
    expect(clean(Array(50000).fill('ok').join('\n'), all).text).toBe('ok  (x50000)')
  })
  it('summarizes detected ecosystem and first error line', () => {
    expect(summarizeLog(samples.python.join('\n'))).toBe("Context: Python | Key line: KeyError: 'id'")
    expect(summarizeLog(samples.rust.join('\n'))).toBe('Context: Rust | Key line: error[E0308]: mismatched types')
    expect(summarizeLog('all good')).toBe('Context: Log')
  })
  it('supports tight mode and custom redaction words', () => {
    const log = '2026-12-14T10:00:00Z info boot\n2026-12-14T10:00:01Z info step 1\n2026-12-14T10:00:02Z info step 2\n2026-12-14T10:00:03Z error failed at internal.acme.dev for alice@acme.io'
    const r = clean(log, { ...all, tight: true, redact: 'internal.acme.dev, alice@acme.io' })
    expect(r.text).not.toContain('2026-12-14T10:00:03Z')
    expect(r.text).not.toContain('internal.acme.dev')
    expect(r.text).not.toContain('alice@acme.io')
    expect(r.text).toContain('[REDACTED]')
    expect(r.text).toContain('[... 2 lines removed ...]')
  })
})
