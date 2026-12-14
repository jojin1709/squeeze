export type Options = { secrets: boolean; onlyErrors: boolean; merge: boolean; tight?: boolean; redact?: string }
export type Result = { text: string; foundError: boolean; linesRemoved: number }

const ANSI = /\x1B\[[0-?]*[ -\/]*[@-~]/g
const IMPORTANT = /error|warn|exception|fail|fatal|panic|traceback|denied|not found|cannot|unresolved|ERR!|ERESOLVE|unable to resolve|could not resolve|ENOENT|EACCES|ECONNREFUSED|ETIMEDOUT/i
const TRACE = /^\s+at |^\s*File ".*", line \d+|^Caused by:|^\s*\.\.\. \d+ more|^stack backtrace:|^E\s{2,}|^\s*[❯●]\s+/
const CONTINUES = /^\s+\S|^\s*\d*\s*\||^\s*\d+\s{2,}\S|^\s*-->|^\s*$/
const CONTEXT = 3
const TIMESTAMP = /\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?Z?\s*/g

const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[PRIVATE KEY]'],
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[JWT]'],
  [/\b(Bearer|Basic|Authorization:\s*Token)\s+[\w.~+\/=-]{8,}/gi, '$1 [TOKEN]'],
  [/\b(sk-[\w-]{16,}|sk_(?:live|test)_\w{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|npm_\w{20,}|glpat-[\w-]{16,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,})/g, '[API KEY]'],
  [/(\w+:\/\/[^\/\s:@]*:)[^\/\s]+@/g, '$1[PASSWORD]@'],
  [/\b((?:Set-)?Cookie:\s*)(?!\[)[^\r\n]+/gi, '$1[REDACTED]'],
  [/((?:password|passwd|pwd|secret|token|api[_-]?key)\w*["']?\s*[=:]\s*)(?!\[)("[^"]*"|'[^']*'|[^\s,;&]+)/gi, '$1[SECRET]'],
]

const shape = (l: string) =>
  l.replace(/\d{4}-\d\d-\d\d[T ][\d:.,]+Z?/g, '').replace(/\d+/g, '#').trim()

export function maskSecrets(input: string): string {
  let out = input
  for (const [re, to] of SECRETS) out = out.replace(re, to)
  return out
}

export function clean(input: string, o: Options): Result {
  let src = input.replace(ANSI, '').replace(/\r\n?/g, '\n')
  if (o.secrets) src = maskSecrets(src)
  if (o.redact) {
    const terms = o.redact.split(',').map(s => s.trim()).filter(Boolean)
    for (const term of terms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      src = src.replace(new RegExp(escaped, 'gi'), '[REDACTED]')
    }
  }
  const ctx = o.tight ? 1 : CONTEXT
  const lines = src.split('\n')

  // mark lines that matter, plus their stack trace / compiler detail
  const key = lines.map(l => IMPORTANT.test(l) || TRACE.test(l))
  for (let i = 1; i < lines.length; i++)
    if (key[i - 1] && CONTINUES.test(lines[i])) key[i] = true
  const foundError = key.some(Boolean)

  const keep = lines.map(() => !(o.onlyErrors && foundError))
  key.forEach((k, i) => {
    if (k) for (let j = Math.max(0, i - ctx); j <= Math.min(lines.length - 1, i + ctx); j++) keep[j] = true
  })

  const out: string[] = []
  let kept = 0
  for (let i = 0; i < lines.length; ) {
    let j = i + 1
    if (!keep[i]) {
      while (j < lines.length && !keep[j]) j++
      out.push(`[... ${j - i} lines removed ...]`)
    } else {
      if (o.merge && !key[i])
        while (j < lines.length && keep[j] && !key[j] && shape(lines[j]) === shape(lines[i])) j++
      const line = o.tight ? lines[i].replace(TIMESTAMP, '') : lines[i]
      out.push(j - i > 1 ? `${line}  (x${j - i})` : line)
      kept++
    }
    i = j
  }
  return { text: out.join('\n'), foundError, linesRemoved: lines.length - kept }
}

export function summarizeLog(text: string): string {
  const source =
    /\bvite\b|Rollup failed/i.test(text) ? 'Vite' :
    /\bnpm (?:ERR!|error|warn)\b|ERESOLVE/i.test(text) ? 'npm' :
    /Traceback \(most recent call last\)|File ".*\.py", line \d+|^\s*E\s{2,}/m.test(text) ? 'Python' :
    /Exception in thread|java\.\w+\.\w+|\tat .+\.java:\d+/m.test(text) ? 'Java' :
    /error\[E\d+\]:|panicked at |--> .*\.rs:\d+/m.test(text) ? 'Rust' :
    'Log'
  const lines = text.split('\n')
  const firstErr = (
    lines.find(l => /error|exception|fail|fatal|panic|ERR!|ERESOLVE/i.test(l)) ??
    lines.find(l => IMPORTANT.test(l))
  )?.trim()
  const snippet = firstErr ? (firstErr.length > 120 ? `${firstErr.slice(0, 117)}...` : firstErr) : ''
  return snippet ? `Context: ${source} | Key line: ${snippet}` : `Context: ${source}`
}
