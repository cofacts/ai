// resvg (SVG → PNG) as WebAssembly, for /article/:id/og.png. The native
// @resvg/resvg-js can't be bundled into .output (a .node addon, per platform);
// the wasm build ships inside the server bundle like the fonts (`?base64`), and
// is only loaded on the first card.

import { Resvg, initWasm } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm?base64'

let ready: Promise<void> | undefined

export async function svgToPng(svg: string) {
  ready ??= initWasm(
    Buffer.from(wasm.slice(wasm.indexOf(',') + 1), 'base64'),
  ).catch((error: unknown) => {
    // Let the next request try again instead of keeping the failure.
    ready = undefined
    throw error
  })
  await ready
  // Every glyph is already a path in satori's SVG, so resvg needs no fonts.
  const resvg = new Resvg(svg, { font: { loadSystemFonts: false } })
  let image: ReturnType<InstanceType<typeof Resvg>['render']> | undefined
  try {
    image = resvg.render()
    // asPng() copies the bytes into a JS-owned Uint8Array, so it stays valid
    // after the wasm objects are freed.
    return image.asPng()
  } finally {
    // wasm-bindgen only frees these when the JS wrapper is garbage-collected,
    // and wasm memory puts no pressure on the JS heap, so under steady og.png
    // traffic the wasm heap grows until it runs out. Free them explicitly,
    // also when render() or asPng() throws.
    try {
      image?.free()
      resvg.free()
    } catch (error) {
      // After a wasm trap (e.g. out of memory) free() throws too: keep the
      // original error.
      console.warn('[og] could not free resvg objects', error)
    }
  }
}
