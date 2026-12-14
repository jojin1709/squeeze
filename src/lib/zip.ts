import { unzipSync, zipSync } from 'fflate'
import { maskSecrets } from './clean'

export type ZipOptions = {
  skipLockfiles: boolean
  maskSecrets: boolean
}

export type ZipCleanResult = {
  zipBytes: Uint8Array
  beforeBytes: number
  afterBytes: number
  totalFiles: number
  keptCount: number
  removedCount: number
  keptPaths: string[]
  removedSample: string[]
  textBundle: string
  usedGitignore: boolean
}

const JUNK_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '.nuxt', 'out',
  'coverage', 'target', '__pycache__', '.venv', 'venv', '.cache',
  '.turbo', '.vercel', '.idea', '.vscode',
])

const JUNK_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])

const LOCKFILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb',
  'cargo.lock', 'poetry.lock', 'composer.lock', 'gemfile.lock',
])

const BINARY_EXTS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.iso', '.dmg', '.pkg', '.msi',
  '.zip', '.tar', '.gz', '.7z', '.rar', '.bin', '.o', '.a', '.class',
  '.jar', '.pyc', '.pyo', '.wasm', '.mp4', '.mov', '.avi', '.mkv',
  '.mp3', '.wav', '.psd', '.ai', '.ttf', '.woff', '.woff2', '.eot',
  '.map', '.ico', '.pdf',
])

const TEXT_EXTS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.rs', '.java',
  '.go', '.rb', '.php', '.json', '.env', '.yml', '.yaml', '.toml',
  '.md', '.txt', '.html', '.css', '.scss', '.sql', '.sh', '.xml',
])

function extOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot).toLowerCase() : ''
}

export function shouldSkipPath(path: string, skipLockfiles = true): boolean {
  if (!path || path.endsWith('/')) return true
  const parts = path.split('/').filter(Boolean)
  const file = (parts[parts.length - 1] ?? '').toLowerCase()
  if (JUNK_FILES.has(file)) return true
  if (skipLockfiles && LOCKFILES.has(file)) return true
  for (let i = 0; i < parts.length - 1; i++) {
    if (JUNK_DIRS.has(parts[i].toLowerCase())) return true
  }
  return BINARY_EXTS.has(extOf(file))
}

export function parseGitignore(content: string): RegExp[] {
  const rules: RegExp[] = []
  for (const raw of content.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('!')) continue

    const dirOnly = line.endsWith('/')
    let pat = dirOnly ? line.slice(0, -1) : line
    const anchored = pat.startsWith('/') || pat.includes('/')
    if (pat.startsWith('/')) pat = pat.slice(1)
    if (!pat) continue

    const regexStr = pat
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*\//g, '\x00')
      .replace(/\*\*/g, '\x01')
      .replace(/\*/g, '[^/]*')
      .replace(/\?/g, '[^/]')
      .replace(/\x00/g, '(?:.*/)?')
      .replace(/\x01/g, '.*')

    const suffix = dirOnly ? '/.*$' : '(?:/.*)?$'
    const prefix = anchored ? '^' : '(?:^|/)'
    rules.push(new RegExp(`${prefix}${regexStr}${suffix}`))
  }
  return rules
}

function findRootGitignore(entries: Record<string, Uint8Array>): { prefix: string; rules: RegExp[] } {
  const decoder = new TextDecoder()
  if (entries['.gitignore']) {
    return { prefix: '', rules: parseGitignore(decoder.decode(entries['.gitignore'])) }
  }
  const paths = Object.keys(entries).filter(p => !p.endsWith('/'))
  if (paths.length === 0) return { prefix: '', rules: [] }
  const firstSeg = paths[0].split('/')[0]
  if (firstSeg && paths.every(p => p.startsWith(`${firstSeg}/`))) {
    const wrapped = `${firstSeg}/.gitignore`
    if (entries[wrapped]) {
      return { prefix: `${firstSeg}/`, rules: parseGitignore(decoder.decode(entries[wrapped])) }
    }
  }
  return { prefix: '', rules: [] }
}

export function buildAsciiTree(paths: string[]): string {
  if (paths.length === 0) return ''
  type Node = Map<string, Node>
  const root: Node = new Map()
  for (const p of paths) {
    let cur = root
    for (const part of p.split('/').filter(Boolean)) {
      if (!cur.has(part)) cur.set(part, new Map())
      cur = cur.get(part)!
    }
  }

  const lines: string[] = []
  function walk(node: Node, indent: string) {
    const keys = Array.from(node.keys()).sort((a, b) => {
      const aDir = node.get(a)!.size > 0
      const bDir = node.get(b)!.size > 0
      if (aDir !== bDir) return aDir ? -1 : 1
      return a < b ? -1 : a > b ? 1 : 0
    })
    keys.forEach((key, idx) => {
      const child = node.get(key)!
      const isLast = idx === keys.length - 1
      lines.push(`${indent}${isLast ? '└── ' : '├── '}${key}${child.size > 0 ? '/' : ''}`)
      if (child.size > 0) walk(child, `${indent}${isLast ? '    ' : '│   '}`)
    })
  }
  walk(root, '')
  return lines.join('\n')
}

function isProbablyText(path: string, bytes: Uint8Array): boolean {
  const ext = extOf(path)
  if (TEXT_EXTS.has(ext)) return true
  const checkLen = Math.min(bytes.length, 512)
  for (let i = 0; i < checkLen; i++) if (bytes[i] === 0) return false
  return checkLen > 0
}

export function cleanZipBytes(data: Uint8Array, opts: ZipOptions): ZipCleanResult {
  const entries = unzipSync(data)
  const { prefix, rules } = findRootGitignore(entries)
  const usedGitignore = rules.length > 0

  const kept: Record<string, Uint8Array> = {}
  const keptPaths: string[] = []
  const removedSample: string[] = []
  const textByPath = new Map<string, string>()
  let totalFiles = 0
  let removedCount = 0

  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  const sortedPaths = Object.keys(entries).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

  for (const path of sortedPaths) {
    const bytes = entries[path]
    if (path.endsWith('/')) continue
    totalFiles++

    const rel = prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path
    const gitignored = usedGitignore && rules.some(re => re.test(rel))

    if (shouldSkipPath(path, opts.skipLockfiles) || gitignored) {
      removedCount++
      if (removedSample.length < 30) removedSample.push(path)
      continue
    }

    let outBytes = bytes
    if (isProbablyText(path, bytes)) {
      const rawText = decoder.decode(bytes)
      const cleanedText = opts.maskSecrets ? maskSecrets(rawText) : rawText
      outBytes = encoder.encode(cleanedText)
      textByPath.set(path, cleanedText)
    }
    kept[path] = outBytes
    keptPaths.push(path)
  }

  const tree = buildAsciiTree(keptPaths)
  const fileBlocks = Array.from(textByPath.entries())
    .map(([p, content]) => `// === ${p} ===\n${content}`)
    .join('\n\n')
  const textBundle = tree ? (fileBlocks ? `${tree}\n\n${fileBlocks}` : tree) : ''

  const zipBytes = zipSync(kept, { level: 6 })
  return {
    zipBytes,
    beforeBytes: data.byteLength,
    afterBytes: zipBytes.byteLength,
    totalFiles,
    keptCount: keptPaths.length,
    removedCount,
    keptPaths,
    removedSample,
    textBundle,
    usedGitignore,
  }
}

export async function squeezeZip(file: File, opts: ZipOptions): Promise<ZipCleanResult> {
  const buf = await file.arrayBuffer()
  return cleanZipBytes(new Uint8Array(buf), opts)
}
