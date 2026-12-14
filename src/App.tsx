import { useEffect, useRef, useState } from 'react'
import { zipSync } from 'fflate'
import { summarizeLog, type Options, type Result } from './lib/clean'
import { createSampleScreenshot, formatBytes, squeezeImage, type SqueezedImage } from './lib/image'
import { squeezeZip, type ZipCleanResult, type ZipOptions } from './lib/zip'

type Done = Result & { before: number; after: number }
type Mode = 'logs' | 'image' | 'zip'
type Legal = 'privacy' | 'terms' | null
type BoolOption = 'onlyErrors' | 'merge' | 'secrets' | 'tight'
const labels: Record<BoolOption, string> = {
  onlyErrors: 'Keep only errors',
  merge: 'Merge repeated lines',
  secrets: 'Hide secrets',
  tight: 'Max squeeze',
}
const pane = 'h-72 sm:h-96 w-full resize-none rounded-2xl border border-black/10 bg-white p-4 font-mono text-xs leading-relaxed shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
const btn = 'rounded-full px-4 py-2 text-sm font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40'
const card = 'rounded-2xl border border-black/5 bg-white/80 px-5 py-4 shadow-xs backdrop-blur'
const MAX_DIMS = [1024, 1280, 1600] as const

const SAMPLE_LOG = [
  'npm warn deprecated inflight@1.0.6: This module is not supported',
  ...Array.from({ length: 18 }, (_, i) => `downloading package-chunk-${i + 1}.tgz...`),
  'vite v8.4.2 building for production...',
  'transforming...',
  'DATABASE_URL=postgres://admin:sup3rS3cretP@ss@db.internal:5432/app',
  'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
  '✗ Build failed in 412ms',
  'error during build:',
  '[vite]: Rollup failed to resolve import "missing-ui-kit" from "src/App.tsx".',
  '    at viteLogError (file:///app/node_modules/vite/dist/node/chunks/dep.js:49123:15)',
  '    at onRollupError (file:///app/node_modules/vite/dist/node/chunks/dep.js:49150:5)',
  ...Array.from({ length: 12 }, (_, i) => `cleaning temp cache ${i + 1}...`),
].join('\n')

const STEPS = ['Paste', 'Clean', 'Copy', 'Ask AI']

export default function App() {
  const [mode, setMode] = useState<Mode>('logs')
  const [input, setInput] = useState('')
  const [options, setOptions] = useState<Options>({ onlyErrors: true, merge: true, secrets: true, tight: false, redact: '' })
  const [done, setDone] = useState<Done | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [dragging, setDragging] = useState(false)
  const [rawImage, setRawImage] = useState<File | null>(null)
  const [maxDim, setMaxDim] = useState<number>(1280)
  const [img, setImg] = useState<SqueezedImage | null>(null)
  const [rawZip, setRawZip] = useState<File | null>(null)
  const [zipOpts, setZipOpts] = useState<ZipOptions>({ skipLockfiles: true, maskSecrets: true })
  const [zipRes, setZipRes] = useState<ZipCleanResult | null>(null)
  const [legal, setLegal] = useState<Legal>(null)
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    if (!legal) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLegal(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [legal])

  useEffect(() => () => { if (img) URL.revokeObjectURL(img.previewUrl) }, [img])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 2500)
    return () => clearTimeout(t)
  }, [note])

  const reset = () => { setDone(null); setNote('') }

  function runWith(text: string, opts: Options) {
    if (!text) return
    workerRef.current?.terminate()
    setBusy(true); setNote('')
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = w
    w.onmessage = e => { setDone(e.data); setBusy(false); w.terminate(); workerRef.current = null }
    w.onerror = () => { setNote('Cleaning failed. Try a smaller log.'); setBusy(false); w.terminate(); workerRef.current = null }
    w.postMessage({ input: text, options: opts })
  }

  const run = () => runWith(input, options)

  async function copy(withPrompt = false) {
    const body = done!.text
    const text = withPrompt
      ? `Here is my cleaned error log. What is causing this and how do I fix it?\n${summarizeLog(body)}\n\n\`\`\`\n${body}\n\`\`\``
      : body
    try {
      await navigator.clipboard.writeText(text)
      setNote(withPrompt ? 'Copied with AI prompt' : 'Copied')
    } catch {
      setNote('Copy was blocked. Select the text and copy it.')
    }
  }

  function downloadLog() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([done!.text], { type: 'text/plain' }))
    a.download = 'cleaned.log'; a.click(); URL.revokeObjectURL(a.href)
  }

  async function processImage(file: File, dim = maxDim) {
    setMode('image')
    setRawImage(file)
    setNote('')
    setBusy(true)
    try {
      const res = await squeezeImage(file, dim)
      setImg(res)
    } catch {
      setNote('Could not read that image.')
    } finally {
      setBusy(false)
    }
  }

  async function copyImage() {
    if (!img) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': img.pngBlob })])
      setNote('Image copied')
    } catch {
      setNote('Image copy was blocked. Use Download instead.')
    }
  }

  function downloadImage() {
    if (!img) return
    const a = document.createElement('a')
    a.href = img.previewUrl
    a.download = `squeezed.${img.ext}`
    a.click()
  }

  function toggleOption(k: BoolOption, checked: boolean) {
    const next = { ...options, [k]: checked }
    setOptions(next)
    if (done && input) runWith(input, next)
    else reset()
  }

  function loadSample() {
    setMode('logs')
    setInput(SAMPLE_LOG)
    runWith(SAMPLE_LOG, options)
  }

  async function loadSampleImage() {
    const sample = await createSampleScreenshot()
    await processImage(sample)
  }

  async function processZip(file: File, nextOpts = zipOpts) {
    setMode('zip')
    setRawZip(file)
    setNote('')
    setBusy(true)
    try {
      const res = await squeezeZip(file, nextOpts)
      setZipRes(res)
    } catch {
      setNote('Could not read that .zip file.')
    } finally {
      setBusy(false)
    }
  }

  async function loadSampleZip() {
    const enc = new TextEncoder()
    const bytes = zipSync({
      'my-app/src/index.ts': enc.encode('const apiKey = "sk-1234567890abcdefghij"\nconsole.log("hello")'),
      'my-app/package.json': enc.encode('{"name":"my-app"}'),
      'my-app/package-lock.json': enc.encode('{"lockfileVersion":3}'),
      'my-app/node_modules/pkg/index.js': enc.encode('module.exports = {}'),
      'my-app/dist/app.js': enc.encode('console.log(1)'),
      'my-app/setup.exe': new Uint8Array([0, 1, 2, 3]),
      'my-app/installer.iso': new Uint8Array([4, 5, 6, 7]),
    })
    const sample = new File([new Uint8Array(bytes)], 'sample-project.zip', { type: 'application/zip' })
    await processZip(sample)
  }

  function downloadZip() {
    if (!zipRes) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([new Uint8Array(zipRes.zipBytes)], { type: 'application/zip' }))
    a.download = rawZip ? `cleaned-${rawZip.name}` : 'squeezed-project.zip'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function copyZipAsText() {
    if (!zipRes?.textBundle) return
    try {
      await navigator.clipboard.writeText(zipRes.textBundle)
      setNote('Copied files as text')
    } catch {
      setNote('Copy was blocked. Use Download clean .zip instead.')
    }
  }

  function clearAll() {
    workerRef.current?.terminate()
    workerRef.current = null
    setBusy(false)
    if (mode === 'logs') {
      setInput('')
      reset()
    } else if (mode === 'image') {
      setRawImage(null)
      setImg(null)
      setNote('')
    } else {
      setRawZip(null)
      setZipRes(null)
      setNote('')
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    if (file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
      await processZip(file)
      return
    }
    if (file.type.startsWith('image/')) {
      await processImage(file)
      return
    }
    setMode('logs')
    const text = await file.text()
    setInput(text)
    runWith(text, options)
  }

  function handlePaste(e: React.ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find(i => i.type.startsWith('image/'))
    const file = item?.getAsFile()
    if (file) {
      e.preventDefault()
      processImage(file)
    }
  }

  const logSaved = done && done.before ? Math.max(0, Math.round((1 - done.after / done.before) * 100)) : 0
  const imgSaved = img && img.beforeBytes ? Math.max(0, Math.round((1 - img.afterBytes / img.beforeBytes) * 100)) : 0
  const zipSaved = zipRes && zipRes.beforeBytes ? Math.max(0, Math.round((1 - zipRes.afterBytes / zipRes.beforeBytes) * 100)) : 0

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12" onPaste={handlePaste}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <img src="/icon.png" alt="Squeeze logo" className="h-11 w-11 shrink-0 rounded-xl shadow-sm" />
          <div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1d1d1f]">Squeeze</h1>
            <p className="mt-0.5 text-sm sm:text-base text-[#6e6e73]">Smaller logs &amp; screenshots, fewer tokens. Everything stays in your browser.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Mode" className="inline-flex rounded-full border border-black/8 bg-white/90 p-1 shadow-2xs">
            <button type="button" role="tab" aria-selected={mode === 'logs'} className={`rounded-full px-3.5 py-1 text-xs font-medium transition cursor-pointer ${mode === 'logs' ? 'bg-[#0071e3] text-white shadow-2xs' : 'text-[#6e6e73] hover:text-[#1d1d1f]'}`} onClick={() => setMode('logs')}>Logs &amp; Text</button>
            <button type="button" role="tab" aria-selected={mode === 'image'} className={`rounded-full px-3.5 py-1 text-xs font-medium transition cursor-pointer ${mode === 'image' ? 'bg-[#0071e3] text-white shadow-2xs' : 'text-[#6e6e73] hover:text-[#1d1d1f]'}`} onClick={() => setMode('image')}>Images</button>
            <button type="button" role="tab" aria-selected={mode === 'zip'} className={`rounded-full px-3.5 py-1 text-xs font-medium transition cursor-pointer ${mode === 'zip' ? 'bg-[#0071e3] text-white shadow-2xs' : 'text-[#6e6e73] hover:text-[#1d1d1f]'}`} onClick={() => setMode('zip')}>Projects (.zip)</button>
          </div>
          <ol aria-label="How it works" className="flex flex-wrap items-center gap-1.5 rounded-full border border-black/8 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-[#6e6e73] shadow-2xs">
            {STEPS.map((step, i) => (
              <li key={step} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true" className="text-black/20">→</span>}
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0071e3]/10 text-[10px] font-semibold text-[#0071e3]">{i + 1}</span>
                <span className="text-[#1d1d1f]">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <section aria-label="Summary stats" className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className={card}>
          <p className="text-xs font-medium uppercase tracking-wide text-[#6e6e73]">% saved</p>
          <p className={`mt-1 text-2xl font-semibold tracking-tight ${(mode === 'logs' ? done : mode === 'image' ? img : zipRes) ? 'text-emerald-600' : 'text-[#1d1d1f]'}`}>
            {mode === 'logs' ? (done ? `${logSaved}%` : '—') : mode === 'image' ? (img ? `${imgSaved}%` : '—') : (zipRes ? `${zipSaved}%` : '—')}
          </p>
          <p className="mt-0.5 text-xs text-[#6e6e73]">
            {mode === 'logs'
              ? (done ? `${done.before.toLocaleString()} → ${done.after.toLocaleString()} tokens` : 'Token reduction')
              : mode === 'image'
                ? (img ? `${formatBytes(img.beforeBytes)} → ${formatBytes(img.afterBytes)}` : 'File size reduction')
                : (zipRes ? `${formatBytes(zipRes.beforeBytes)} → ${formatBytes(zipRes.afterBytes)}` : 'Archive size reduction')}
          </p>
        </div>
        <div className={card}>
          <p className="text-xs font-medium uppercase tracking-wide text-[#6e6e73]">{mode === 'logs' ? 'Lines removed' : mode === 'image' ? 'Dimensions' : 'Files removed'}</p>
          <p className={`mt-1 text-2xl font-semibold tracking-tight ${(mode === 'logs' ? done : mode === 'image' ? img : zipRes) ? 'text-[#0071e3]' : 'text-[#1d1d1f]'}`}>
            {mode === 'logs'
              ? (done ? done.linesRemoved.toLocaleString() : '—')
              : mode === 'image'
                ? (img ? `${img.width}×${img.height}` : '—')
                : (zipRes ? zipRes.removedCount.toLocaleString() : '—')}
          </p>
          <p className="mt-0.5 text-xs text-[#6e6e73]">
            {mode === 'logs'
              ? 'Noise & duplicates trimmed'
              : mode === 'image'
                ? (img ? `From ${img.origWidth}×${img.origHeight}` : 'Resized for AI vision')
                : (zipRes ? `${zipRes.keptCount.toLocaleString()} source files kept` : 'node_modules, .git, .exe, .iso')}
          </p>
        </div>
        <div className={card}>
          <p className="text-xs font-medium uppercase tracking-wide text-[#6e6e73]">Runs in your browser</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-[#1d1d1f]">
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
            100% local
          </p>
          <p className="mt-0.5 text-xs text-[#6e6e73]">No backend, AI API, or tracking</p>
        </div>
      </section>

      {mode === 'logs' ? (
        <>
          <div className="my-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
            {(Object.keys(labels) as BoolOption[]).map(k => (
              <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-black/8 bg-white/80 px-3.5 py-1.5 text-sm text-[#1d1d1f] shadow-2xs select-none">
                <input type="checkbox" className="accent-[#0071e3]" checked={Boolean(options[k])} onChange={e => toggleOption(k, e.target.checked)} />
                {labels[k]}
              </label>
            ))}
            <input
              type="text"
              aria-label="Hide custom words"
              placeholder="Hide words (comma-separated)"
              className="w-52 rounded-full border border-black/10 bg-white/90 px-3.5 py-1.5 text-sm text-[#1d1d1f] placeholder:text-[#86868b] shadow-2xs outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/20"
              value={options.redact ?? ''}
              onChange={e => setOptions({ ...options, redact: e.target.value })}
              onBlur={() => { if (done && input) run() }}
              onKeyDown={e => { if (e.key === 'Enter' && input) run() }}
            />
            <label className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`}>
              Upload file
              <input type="file" accept=".log,.txt,image/*" className="sr-only" onChange={e => { handleFile(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} onClick={loadSample}>Try sample log</button>
            {input && <button type="button" className={`${btn} border border-black/10 bg-white text-[#6e6e73] shadow-2xs hover:bg-gray-50`} onClick={clearAll}>Clear</button>}
            <button type="button" className={`${btn} ml-auto bg-[#0071e3] text-white shadow-xs hover:bg-[#0077ed]`} disabled={!input || busy} onClick={run}>{busy ? 'Cleaning…' : 'Clean log'}</button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <textarea
              aria-label="Your log"
              className={`${pane} ${dragging ? 'border-dashed border-[#0071e3] bg-blue-50/40 ring-2 ring-blue-500/20' : ''}`}
              placeholder="Paste or drop a .log / .txt file (Ctrl+Enter to clean, or paste a screenshot)"
              value={input}
              onChange={e => { setInput(e.target.value); reset() }}
              onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && input && !busy) { e.preventDefault(); run() } }}
              onDragOver={e => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]) }}
            />
            <textarea aria-label="Cleaned log" className={`${pane} ${done ? 'border-emerald-500/25 bg-[#fafdfb]' : 'bg-[#fafafa]'}`} readOnly placeholder="The cleaned log appears here" value={done?.text ?? ''} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} disabled={!done} onClick={() => copy(false)}>Copy</button>
            <button type="button" className={`${btn} border border-black/10 bg-[#0071e3]/10 text-[#0071e3] shadow-2xs hover:bg-[#0071e3]/15`} disabled={!done} onClick={() => copy(true)}>Copy for AI</button>
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} disabled={!done} onClick={downloadLog}>Download</button>
            {note && <span role="status" className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700">{note}</span>}
            {done && <p className="ml-auto text-sm text-[#6e6e73]">About {done.before.toLocaleString()} → {done.after.toLocaleString()} tokens, <b className="text-[#1d1d1f]">{logSaved}% saved</b>, {done.linesRemoved.toLocaleString()} lines removed</p>}
          </div>
          {done && !done.foundError && <p className="mt-3 text-sm text-amber-700">No error lines found, so nothing was cut as noise.</p>}
        </>
      ) : mode === 'image' ? (
        <>
          <div className="my-6 flex flex-wrap items-center gap-3 sm:gap-4">
            <span className="text-sm text-[#6e6e73]">Max size:</span>
            {MAX_DIMS.map(d => (
              <button
                key={d}
                type="button"
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition cursor-pointer ${maxDim === d ? 'bg-[#0071e3] text-white' : 'border border-black/8 bg-white/80 text-[#1d1d1f] hover:bg-gray-50'}`}
                onClick={() => { setMaxDim(d); if (rawImage) processImage(rawImage, d) }}
              >
                {d}px
              </button>
            ))}
            <label className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`}>
              Upload image
              <input type="file" accept="image/*" className="sr-only" onChange={e => { handleFile(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} onClick={loadSampleImage}>Try sample image</button>
            {img && <button type="button" className={`${btn} border border-black/10 bg-white text-[#6e6e73] shadow-2xs hover:bg-gray-50`} onClick={clearAll}>Clear</button>}
          </div>

          <div
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]) }}
            className={`flex min-h-72 flex-col items-center justify-center rounded-2xl border border-black/10 bg-white p-6 text-center shadow-xs ${dragging ? 'border-dashed border-[#0071e3] bg-blue-50/40 ring-2 ring-blue-500/20' : ''}`}
          >
            {img ? (
              <img src={img.previewUrl} alt="Squeezed preview" className="max-h-96 rounded-xl border border-black/5 object-contain" />
            ) : (
              <p className="text-sm text-[#6e6e73]">Paste a screenshot (<kbd className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-xs">Ctrl+V</kbd>), drop an image here, or click <b>Upload image</b>.</p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={`${btn} bg-[#0071e3] text-white shadow-xs hover:bg-[#0077ed]`} disabled={!img || busy} onClick={copyImage}>Copy image</button>
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} disabled={!img || busy} onClick={downloadImage}>Download .{img?.ext ?? 'webp'}</button>
            {note && <span role="status" className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700">{note}</span>}
            {img && <p className="ml-auto text-sm text-[#6e6e73]">{formatBytes(img.beforeBytes)} → {formatBytes(img.afterBytes)}, <b className="text-[#1d1d1f]">{imgSaved}% saved</b></p>}
          </div>
        </>
      ) : (
        <>
          <div className="my-6 flex flex-wrap items-center gap-3 sm:gap-4">
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-black/8 bg-white/80 px-3.5 py-1.5 text-sm text-[#1d1d1f] shadow-2xs select-none">
              <input type="checkbox" className="accent-[#0071e3]" checked={zipOpts.skipLockfiles} onChange={e => { const next = { ...zipOpts, skipLockfiles: e.target.checked }; setZipOpts(next); if (rawZip) processZip(rawZip, next) }} />
              Skip lockfiles
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-black/8 bg-white/80 px-3.5 py-1.5 text-sm text-[#1d1d1f] shadow-2xs select-none">
              <input type="checkbox" className="accent-[#0071e3]" checked={zipOpts.maskSecrets} onChange={e => { const next = { ...zipOpts, maskSecrets: e.target.checked }; setZipOpts(next); if (rawZip) processZip(rawZip, next) }} />
              Hide secrets
            </label>
            <label className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`}>
              Upload .zip
              <input type="file" accept=".zip,application/zip" className="sr-only" onChange={e => { handleFile(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <button type="button" className={`${btn} border border-black/10 bg-white text-[#1d1d1f] shadow-2xs hover:bg-gray-50`} onClick={loadSampleZip}>Try sample .zip</button>
            {zipRes?.usedGitignore && <span className="rounded-full bg-[#0071e3]/10 px-3 py-1 text-xs font-medium text-[#0071e3]">.gitignore applied</span>}
            {zipRes && <button type="button" className={`${btn} border border-black/10 bg-white text-[#6e6e73] shadow-2xs hover:bg-gray-50`} onClick={clearAll}>Clear</button>}
          </div>

          <div
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]) }}
            className={`rounded-2xl border border-black/10 bg-white p-6 shadow-xs ${dragging ? 'border-dashed border-[#0071e3] bg-blue-50/40 ring-2 ring-blue-500/20' : ''}`}
          >
            {zipRes ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">Kept for AI ({zipRes.keptCount})</p>
                  <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-black/5 bg-[#fafdfb] p-3 font-mono text-xs text-[#1d1d1f]">
                    {zipRes.keptPaths.map(p => <li key={p} className="truncate">{p}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#6e6e73]">Removed ({zipRes.removedCount})</p>
                  <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-black/5 bg-[#fafafa] p-3 font-mono text-xs text-[#6e6e73]">
                    {zipRes.removedSample.map(p => <li key={p} className="truncate line-through">{p}</li>)}
                    {zipRes.removedCount > zipRes.removedSample.length && (
                      <li className="pt-1 italic">...and {zipRes.removedCount - zipRes.removedSample.length} more</li>
                    )}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="flex min-h-56 flex-col items-center justify-center text-center">
                <p className="text-sm text-[#6e6e73]">Drop a project <b>.zip</b> here or click <b>Upload .zip</b> to strip <code className="rounded bg-black/5 px-1.5 py-0.5 text-xs">node_modules</code>, <code className="rounded bg-black/5 px-1.5 py-0.5 text-xs">.git</code>, <code className="rounded bg-black/5 px-1.5 py-0.5 text-xs">.exe</code>, and <code className="rounded bg-black/5 px-1.5 py-0.5 text-xs">.iso</code> files.</p>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={`${btn} bg-[#0071e3] text-white shadow-xs hover:bg-[#0077ed]`} disabled={!zipRes || busy} onClick={downloadZip}>Download clean .zip</button>
            <button type="button" className={`${btn} border border-black/10 bg-[#0071e3]/10 text-[#0071e3] shadow-2xs hover:bg-[#0071e3]/15`} disabled={!zipRes?.textBundle || busy} onClick={copyZipAsText}>Copy as text</button>
            {note && <span role="status" className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700">{note}</span>}
            {zipRes && <p className="ml-auto text-sm text-[#6e6e73]">{formatBytes(zipRes.beforeBytes)} → {formatBytes(zipRes.afterBytes)}, <b className="text-[#1d1d1f]">{zipSaved}% saved</b></p>}
          </div>
        </>
      )}
      <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-black/5 pt-4 text-center text-xs text-[#86868b]">
        <span>Built by <a href="https://www.linkedin.com/in/jojin-john/" target="_blank" rel="noopener noreferrer" className="font-medium text-[#1d1d1f] underline-offset-2 hover:text-[#0071e3] hover:underline">JOJIN JOHN</a></span>
        <span>·</span>
        <a href="https://www.linkedin.com/in/jojin-john/" target="_blank" rel="noopener noreferrer" className="hover:text-[#0071e3] underline-offset-2 hover:underline">LinkedIn</a>
        <span>·</span>
        <span>© {new Date().getFullYear()} All Rights Reserved</span>
        <span>·</span>
        <button type="button" className="cursor-pointer hover:text-[#1d1d1f] underline-offset-2 hover:underline" onClick={() => setLegal('privacy')}>Privacy</button>
        <span>·</span>
        <button type="button" className="cursor-pointer hover:text-[#1d1d1f] underline-offset-2 hover:underline" onClick={() => setLegal('terms')}>Terms</button>
      </footer>

      {legal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={legal === 'privacy' ? 'Privacy Policy' : 'Terms and Conditions'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-xs"
          onClick={() => setLegal(null)}
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-black/10 bg-white p-6 text-sm text-[#1d1d1f] shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-black/8 pb-3">
              <h2 className="text-lg font-semibold">{legal === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}</h2>
              <button type="button" aria-label="Close" className="rounded-full px-2.5 py-1 text-xs font-medium text-[#6e6e73] hover:bg-black/5 hover:text-[#1d1d1f] cursor-pointer" onClick={() => setLegal(null)}>Done</button>
            </div>
            {legal === 'privacy' ? (
              <div className="mt-4 space-y-3 leading-relaxed text-[#424245]">
                <p><strong>100% Local Processing:</strong> Squeeze cleans logs, masks secrets, counts tokens, and compresses screenshots entirely inside your browser. No text, logs, or images are ever uploaded to a server.</p>
                <p><strong>No Tracking or AI APIs:</strong> Squeeze does not use analytics, tracking cookies, accounts, or third-party AI APIs.</p>
                <p><strong>Clipboard &amp; Files:</strong> Files you drop or upload stay in browser memory. Clipboard writes happen only when you click Copy, Copy for AI, or Copy image.</p>
                <p><strong>Contact:</strong> Questions? Email <a className="text-[#0071e3] hover:underline" href="mailto:jojinn1709@gmail.com">jojinn1709@gmail.com</a>.</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 leading-relaxed text-[#424245]">
                <p><strong>Use &amp; Responsibility:</strong> Squeeze is provided to help trim logs and compress images before sharing with AI tools. Secret masking is pattern-based—always review cleaned output before sharing sensitive data.</p>
                <p><strong>Intellectual Property:</strong> © {new Date().getFullYear()} JOJIN JOHN. All Rights Reserved. You may use the hosted web app, but copying or redistributing the source code without written permission is prohibited.</p>
                <p><strong>Disclaimer:</strong> Squeeze is provided &ldquo;as is&rdquo; without warranties of any kind. The author is not liable for any damages resulting from use of the tool or unredacted output.</p>
                <p><strong>Contact:</strong> <a className="text-[#0071e3] hover:underline" href="mailto:jojinn1709@gmail.com">jojinn1709@gmail.com</a>.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
