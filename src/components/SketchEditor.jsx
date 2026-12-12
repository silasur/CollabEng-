import { useEffect, useId, useRef, useState } from 'react'
import { drawSketch, sketchWidth, sketchHeight } from './sketchDrawing'

const tools = ['pen', 'eraser', 'line', 'arrow', 'rectangle', 'circle', 'text']

export default function SketchEditor({ onAdd, pdfFile, printoutFile }) {
  const isPrintout = Boolean(pdfFile || printoutFile)
  const dialog = useRef(null)
  const canvas = useRef(null)
  const stroke = useRef(null)
  const titleId = useId()
  const loadId = useRef(0)
  const pdfTask = useRef(null)
  const [pdf, setPdf] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [inlineOpen, setInlineOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [tool, setTool] = useState(isPrintout ? 'arrow' : 'pen')
  const [color, setColor] = useState('#172b46')
  const [width, setWidth] = useState(3)
  const [text, setText] = useState('')
  const [name, setName] = useState(pdfFile ? `${pdfFile.name.replace(/\.pdf$/i, '')} – annotated` : printoutFile?.name.replace(/\.png$/i, '') ?? 'Engineering sketch')
  const [shapes, setShapes] = useState([])
  const [future, setFuture] = useState([])
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const drawingWidth = sheet?.width ?? sketchWidth
  const drawingHeight = sheet?.height ?? sketchHeight

  useEffect(() => () => {
    loadId.current += 1
    void pdfTask.current?.destroy().catch(() => {})
    pdfTask.current = null
  }, [])

  useEffect(() => {
    if (canvas.current) drawSketch(canvas.current, preview ? [...shapes, preview] : shapes, sheet || false)
  }, [shapes, preview, sheet, inlineOpen])

  async function loadPage(pageNumber) {
    const id = ++loadId.current
    setLoading(true)
    setError('')
    try {
      const { openPdfPrintout, renderPdfPrintout } = await import('./pdfPrintout')
      if (id !== loadId.current) return
      if (!pdfTask.current) {
        const task = await openPdfPrintout(pdfFile)
        if (id !== loadId.current) {
          await task.destroy()
          return
        }
        pdfTask.current = task
      }
      const document = await pdfTask.current.promise
      const image = await renderPdfPrintout(document, pageNumber)
      if (id !== loadId.current) return
      setPdf(document)
      setPage(pageNumber)
      setSheet(image)
    } catch {
      if (id === loadId.current) setError('This PDF page could not be opened. Try an unlocked PDF.')
    } finally {
      if (id === loadId.current) setLoading(false)
    }
  }

  function commit(shape) {
    setShapes((previous) => [...previous, shape])
    setFuture([])
  }

  function point(event) {
    const bounds = canvas.current.getBoundingClientRect()
    return { x: Math.max(0, Math.min(drawingWidth, (event.clientX - bounds.left) * drawingWidth / bounds.width)),
      y: Math.max(0, Math.min(drawingHeight, (event.clientY - bounds.top) * drawingHeight / bounds.height)) }
  }

  function start(event) {
    if (saving || loading || (isPrintout && !sheet) || event.button !== 0 || !event.isPrimary) return
    const p = point(event)
    if (tool === 'text') {
      if (text.trim()) commit({ tool, color, width, text: text.trim(), points: [p] })
      else setError('Enter text, then click where you want to place it.')
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    stroke.current = { pointerId: event.pointerId, tool, color, width, points: [p] }
    setPreview({ ...stroke.current })
    setError('')
  }

  function move(event) {
    const current = stroke.current
    if (!current || current.pointerId !== event.pointerId) return
    const p = point(event)
    current.points = current.tool === 'pen' || current.tool === 'eraser'
      ? [...current.points, p] : [current.points[0], p]
    setPreview({ ...current })
  }

  function finish(event) {
    if (!stroke.current || stroke.current.pointerId !== event.pointerId) return
    move(event)
    commit({ ...stroke.current })
    stroke.current = null
    setPreview(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  function reset() {
    stroke.current = null
    setShapes([])
    setFuture([])
    setPreview(null)
    setError('')
  }

  function addToNote() {
    if ((!sheet && !shapes.some((shape) => shape.tool !== 'eraser')) || saving || loading) return
    setSaving(true)
    setError('')
    const output = document.createElement('canvas')
    output.width = drawingWidth
    output.height = drawingHeight
    drawSketch(output, shapes, sheet || true)
    output.toBlob((blob) => {
      setSaving(false)
      if (!isPrintout && !dialog.current?.open) return
      if (!blob) { setError('Unable to create the sketch image. Please try again.'); return }
      const base = (name.trim() || 'Engineering sketch').replace(/[/\\]/g, '-').replace(/\.png$/i, '')
      const image = new File([blob], `${base}.png`, { type: 'image/png', lastModified: Date.now() })
      if (isPrintout) image.notebookPrintout = true
      onAdd(image)
      closeEditor()
      reset()
    }, 'image/png')
  }

  function closeEditor() {
    if (isPrintout) setInlineOpen(false)
    else dialog.current.close()
  }

  const editor = (
    <>
        <header className="nb-tool-heading">
          <h2 id={titleId}>{isPrintout ? 'PDF printout' : 'Draw a sketch'}</h2>
          <button type="button" disabled={saving} onClick={closeEditor} aria-label="Close drawing editor">×</button>
        </header>
        <label className="nb-sketch-name">Sketch name<input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></label>
        {pdf && pdf.numPages > 1 && (
          <label className="nb-sketch-name">PDF page
            <select value={page} disabled={loading || saving || shapes.length > 0}
              onChange={(event) => void loadPage(Number(event.target.value))}>
              {Array.from({ length: pdf.numPages }, (_, index) => (
                <option key={index + 1} value={index + 1}>{index + 1} of {pdf.numPages}</option>
              ))}
            </select>
          </label>
        )}
        <fieldset className="nb-sketch-controls" disabled={saving || loading || Boolean(isPrintout && !sheet)}>
          <legend className="nb-visually-hidden">Drawing tools</legend>
          <div className="nb-sketch-tools" role="group" aria-label="Tool">
            {tools.map((item) => <button key={item} type="button" aria-pressed={tool === item}
              onClick={() => setTool(item)}>{item === 'circle' ? 'Ellipse' : item[0].toUpperCase() + item.slice(1)}</button>)}
          </div>
          <label>Colour<input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
          <label>Width<select value={width} onChange={(event) => setWidth(Number(event.target.value))}>
            {[2, 3, 5, 8].map((value) => <option key={value} value={value}>{value} px</option>)}
          </select></label>
          <button type="button" disabled={!shapes.length} onClick={() => {
            setFuture((previous) => [...previous, shapes.at(-1)])
            setShapes((previous) => previous.slice(0, -1))
          }}>Undo</button>
          <button type="button" disabled={!future.length} onClick={() => {
            setShapes((previous) => [...previous, future.at(-1)])
            setFuture((previous) => previous.slice(0, -1))
          }}>Redo</button>
        </fieldset>
        {tool === 'text' && <label className="nb-sketch-text">Text to place
          <input value={text} maxLength={200} placeholder="Enter a label, then click the canvas" onChange={(event) => setText(event.target.value)} />
        </label>}
        <p className="nb-tool-help">{isPrintout ? 'Draw an arrow or place text on the PDF page. The annotated page will appear in your note.' : 'Draw with a mouse, touch or stylus. The sketch will be added as a PNG image.'}</p>
        <canvas ref={canvas} className="nb-sketch-canvas" data-printout={isPrintout} width={drawingWidth} height={drawingHeight} hidden={Boolean(isPrintout && !sheet)}
          aria-label={isPrintout ? 'PDF printout annotation area' : 'Sketch drawing area'} onPointerDown={start} onPointerMove={move} onPointerUp={finish}
          onPointerCancel={() => { stroke.current = null; setPreview(null) }} />
        {loading && <p role="status">Loading PDF page…</p>}
        {error && <p role="alert">{error}</p>}
        <footer className="nb-tool-footer">
          <button type="button" disabled={saving} onClick={closeEditor}>Cancel</button>
          <button type="button" className="nb-primary" disabled={saving || loading || (!sheet && !shapes.some((shape) => shape.tool !== 'eraser'))}
            onClick={addToNote}>{saving ? 'Adding…' : 'Add to note'}</button>
        </footer>
    </>
  )

  if (isPrintout) {
    return inlineOpen ? (
      <section className="nb-inline-printout" aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault()
        }}>
        {editor}
      </section>
    ) : (
      <button className="nb-secondary" type="button" onClick={() => {
        setInlineOpen(true)
        if (sheet || loading) return
        if (pdfFile) {
          void loadPage(1)
        } else {
          const id = ++loadId.current
          setLoading(true)
          setError('')
          createImageBitmap(printoutFile).then((image) => {
            try {
              if (id !== loadId.current) return
              const output = document.createElement('canvas')
              output.width = image.width
              output.height = image.height
              output.getContext('2d').drawImage(image, 0, 0)
              setSheet(output)
            } finally {
              image.close()
            }
          }).catch(() => {
            if (id === loadId.current) setError('This printout could not be opened.')
          }).finally(() => {
            if (id === loadId.current) setLoading(false)
          })
        }
      }}>{pdfFile ? 'Insert PDF printout' : 'Annotate printout'}</button>
    )
  }

  return (
    <>
      <button className="nb-secondary" type="button" onClick={() => dialog.current.showModal()}>+ Draw sketch</button>
      <dialog ref={dialog} className="nb-tool-dialog nb-sketch-dialog" aria-labelledby={titleId}
        onCancel={(event) => { if (saving) event.preventDefault() }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault()
        }}>
        {editor}
      </dialog>
    </>
  )
}
