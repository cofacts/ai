import { readFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-wasm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { svgToPng } from '../og/resvg.server'

// Vitest on Node ≥ 24 would load the real .wasm as an ES module; hand it the bytes instead.
vi.mock('@resvg/resvg-wasm/index_bg.wasm?base64', () => ({
  default: readFileSync(
    'node_modules/@resvg/resvg-wasm/index_bg.wasm',
  ).toString('base64'),
}))

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="#fc0"/></svg>'

afterEach(() => vi.restoreAllMocks())

describe('svgToPng', () => {
  it('returns a PNG that is still readable after the wasm objects are freed', async () => {
    const free = vi.spyOn(Resvg.prototype, 'free')
    const png = await svgToPng(SVG)

    expect(Array.from(png.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(free).toHaveBeenCalledTimes(1)
    // The bytes are a copy, not a view into freed wasm memory.
    expect(png.some((byte) => byte !== 0)).toBe(true)
    expect(png.length).toBeGreaterThan(50)
  })

  it('frees the Resvg even when render() throws', async () => {
    const free = vi.spyOn(Resvg.prototype, 'free')
    vi.spyOn(Resvg.prototype, 'render').mockImplementation(() => {
      throw new Error('render failed')
    })

    await expect(svgToPng(SVG)).rejects.toThrow('render failed')
    expect(free).toHaveBeenCalledTimes(1)
  })
})
