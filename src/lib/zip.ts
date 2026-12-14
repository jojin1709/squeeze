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

function isProbablyText(path: string, bytes: Uint8Array): boolean {
  const ext = extOf(path)
  if (TEXT_EXTS.has(ext)) return true
  const checkLen = Math.min(bytes.length, 512)
  for (let i = 0; i < checkLen; i++) if (bytes[i] === 0) return false
  return checkLen > 0
}

export function cleanZipBytes(data: Uint8Array, opts: ZipOptions): ZipCleanResult {
  const entries = unzipSync(data)
  const kept: Record<string, Uint8Array> = {}
  const keptPaths: string[] = []
  const removedSample: string[] = []
  const textParts: string[] = []
  let totalFiles = 0
  let removedCount = 0

  const decoder = new TextDecoder()
  const encoder = new TextEncoder()

  for (const [path, bytes] of Object.entries(entries)) {
    if (path.endsWith('/')) continue
    totalFiles++
    if (shouldSkipPath(path, opts.skipLockfiles)) {
      removedCount++
      if (removedSample.length < 30) removedSample.push(path)
      continue
    }
    let outBytes = bytes
    if (isProbablyText(path, bytes)) {
      const rawText = decoder.decode(bytes)
      const cleanedText = opts.maskSecrets ? maskSecrets(rawText) : rawText
      outBytes = encoder.encode(cleanedText)
      textParts.push(`// === ${path} ===\n${cleanedText}`)
    }
    kept[path] = outBytes
    keptPaths.push(path)
  }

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
    textBundle: textParts.join('\n\n'),
  }
}

export async function squeezeZip(file: File, opts: ZipOptions): Promise<ZipCleanResult> {
  const buf = await file.arrayBuffer()
  return cleanZipBytes(new Uint8Array(buf), opts)
}
