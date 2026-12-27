import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createWorldSelector } from '../src/ui/selector.js'

// Un documento mínimo: lo justo para crear los botones y tocarlos.
function fakeDocument() {
  const make = () => {
    const attrs = {}, on = {}, classes = new Set(), el = {
      children: [], dataset: {}, parent: null, innerHTML: '', textContent: '',
      style: { setProperty(k, v) { this[k] = v } },
      classList: { toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
      setAttribute: (k, v) => { attrs[k] = v }, getAttribute: (k) => attrs[k],
      addEventListener: (k, f) => { (on[k] ??= []).push(f) },
      fire: (k, e = {}) => (on[k] ?? []).forEach((f) => f(e)),
      appendChild: (c) => { c.parent = el; el.children.push(c); return c },
      contains: (x) => { for (let n = x; n; n = n.parent) if (n === el) return true; return false },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 46 }),
    }
    return el
  }
  return { ...make(), createElement: make, head: make(), body: make() }
}
const WORLDS = [{ id: 'land', name: 'Bosque', accent: '#0f0', ready: true }, { id: 'clinic', name: 'Clínica', accent: '#f0f', ready: true }]

describe('selector de mundos en pantallas chicas', () => {
  let doc, select, shake, sel, toggle, tile, open
  beforeEach(() => {
    vi.useFakeTimers()
    doc = fakeDocument()
    vi.stubGlobal('document', doc)
    select = vi.fn((id) => sel.setActive(id)); shake = vi.fn()
    sel = createWorldSelector(WORLDS, 'land', select, shake)
    toggle = sel.el.children.find((b) => b.className === 'tog')
    tile = (id) => sel.el.children.find((b) => b.dataset.id === id)
    open = () => sel.el.classList.contains('open')
    expect(toggle, 'falta el botón que abre los mundos').toBeDefined()
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  it('parte recogido, y el botón abre y cierra', () => {
    expect(open()).toBe(false)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    toggle.fire('click')
    expect(open()).toBe(true)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    toggle.fire('click')
    expect(open()).toBe(false)
  })
  it('al elegir un mundo se recoge y el botón toma su dibujo y su color', () => {
    const was = toggle.innerHTML
    toggle.fire('click')
    tile('clinic').fire('click')
    expect(select).toHaveBeenCalledWith('clinic')
    expect(open()).toBe(false)
    expect(toggle.innerHTML).not.toBe(was)
    expect(toggle.style['--tile-accent']).toBe('#f0f')
  })
  it('tocar fuera lo recoge; tocar adentro o agitar, no', () => {
    toggle.fire('click')
    doc.fire('pointerdown', { target: tile('clinic') })
    expect(open()).toBe(true)
    sel.el.children.find((b) => b.className === 'shk').fire('click')
    expect(shake).toHaveBeenCalledTimes(1)
    expect(open()).toBe(true)
    doc.fire('pointerdown', { target: doc.body })
    expect(open()).toBe(false)
  })
})
