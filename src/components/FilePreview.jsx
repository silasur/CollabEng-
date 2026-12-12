import { lazy, Suspense, useEffect, useRef, useState } from 'react'

const CadPreview = lazy(() => import('./CadPreview'))

function BrowserPreview({ file, name, kind }) {
  const element = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const target = element.current
    const url = URL.createObjectURL(kind === 'pdf' ? file.slice(0, file.size, 'application/pdf') : file)
    target.src = url
    return () => {
      target.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [file, kind])

  return kind === 'pdf'
    ? <iframe ref={element} className="fl-preview-pdf" title={name} />
    : <>
        <img ref={element} className="fl-preview-image" alt={name} hidden={failed} onError={() => setFailed(true)} />
        {failed && <p role="status">Image preview unavailable.</p>}
      </>
}

export default function FilePreview({ entry, preview, kind }) {
  return kind === 'cad' ? (
    <Suspense fallback={<p role="status">Loading 3D viewer…</p>}>
      <CadPreview file={entry.file} name={entry.name} />
    </Suspense>
  ) : (
    <>
      {preview.id !== entry.id && <p>Linked preview · {preview.name}</p>}
      <BrowserPreview file={preview.file} name={preview.name} kind={kind} />
    </>
  )
}
