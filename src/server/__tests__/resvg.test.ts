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

afterEach(() => {
  vi.restoreAllMocks()
  vi.doUnmock('@resvg/resvg-wasm')
  vi.resetModules()
})

/** Counts free() calls on the images that render() returns. */
function spyOnImageFree() {
  const imageFree = vi.fn()
  const render = Resvg.prototype.render
  vi.spyOn(Resvg.prototype, 'render').mockImplementation(function (
    this: InstanceType<typeof Resvg>,
  ) {
    const image = render.call(this)
    const free = image.free.bind(image)
    image.free = () => {
      imageFree()
      free()
    }
    return image
  })
  return imageFree
}

describe('svgToPng', () => {
  it('returns a PNG that is still readable after the wasm objects are freed', async () => {
    const free = vi.spyOn(Resvg.prototype, 'free')
    const imageFree = spyOnImageFree()
    const png = await svgToPng(SVG)

    expect(Array.from(png.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(free).toHaveBeenCalledTimes(1)
    expect(imageFree).toHaveBeenCalledTimes(1)
    // The bytes are a copy: a view into wasm memory would sit in a far larger buffer.
    expect(png.buffer.byteLength).toBe(png.byteLength)
  })

  it('frees the Resvg even when render() throws', async () => {
    const free = vi.spyOn(Resvg.prototype, 'free')
    vi.spyOn(Resvg.prototype, 'render').mockImplementation(() => {
      throw new Error('render failed')
    })

    await expect(svgToPng(SVG)).rejects.toThrow('render failed')
    expect(free).toHaveBeenCalledTimes(1)
  })

  it('keeps the original error when free() throws as well', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Resvg.prototype, 'render').mockImplementation(() => {
      throw new Error('render failed')
    })
    vi.spyOn(Resvg.prototype, 'free').mockImplementation(() => {
      throw new Error('free failed')
    })

    await expect(svgToPng(SVG)).rejects.toThrow('render failed')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('loads the wasm again after a failed load', async () => {
    const initWasm = vi
      .fn()
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValue(undefined)
    vi.resetModules()
    vi.doMock('@resvg/resvg-wasm', () => ({
      initWasm,
      Resvg: class {
        render() {
          return { asPng: () => new Uint8Array([1]), free() {} }
        }
        free() {}
      },
    }))
    const { svgToPng: freshSvgToPng } = await import('../og/resvg.server')

    await expect(freshSvgToPng(SVG)).rejects.toThrow('load failed')
    await expect(freshSvgToPng(SVG)).resolves.toEqual(new Uint8Array([1]))
    await freshSvgToPng(SVG)
    expect(initWasm).toHaveBeenCalledTimes(2)
  })
})
