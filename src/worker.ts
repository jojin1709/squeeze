import { encode } from 'gpt-tokenizer/encoding/cl100k_base'
import { clean, type Options } from './lib/clean'
self.onmessage = (e: MessageEvent<{ input: string; options: Options }>) => {
  const { input, options } = e.data
  const r = clean(input, options)
  const count = (s: string) => encode(s, { allowedSpecial: 'all' }).length
  self.postMessage({ ...r, before: count(input), after: count(r.text) })
}
