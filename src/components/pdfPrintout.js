import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function openPdfPrintout(file) {
  const data = await file.arrayBuffer()
  return getDocument({ data, isEvalSupported: false, enableXfa: false })
}

export async function renderPdfPrintout(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber)
  const original = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: 1500 / Math.max(original.width, original.height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
  return canvas
}
