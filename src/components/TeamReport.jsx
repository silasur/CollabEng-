import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Collaboration from '@tiptap/extension-collaboration'
import * as Y from 'yjs'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AppHeader from './AppHeader'
import { mergeReport, readReport, reportMetadata, savedTeamReport, teamReportKey } from './teamReportStorage'
import { useWorkspace } from './WorkspaceData'
import './TeamReport.css'


function encodeReport(doc) {
  const bytes = Y.encodeStateAsUpdate(doc)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function ReportWorkspace({ doc, status, onClose, name }) {
  const picker = useRef(null)
  const currentEditor = useRef(null)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2] }, undoRedo: false, orderedList: false,
        blockquote: false, codeBlock: false, code: false, horizontalRule: false, link: false,
      }),
      Image.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
          minWidth: 48,
          minHeight: 24,
          alwaysPreserveAspectRatio: true,
        },
      }),
      Collaboration.configure({ document: doc, field: 'report' }),
    ],
    editorProps: {
      attributes: { 'aria-label': 'Report content', role: 'textbox', 'aria-multiline': 'true' },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files
        if (!files?.length) return false
        const image = Array.from(files).find(({ type }) => ['image/png', 'image/jpeg'].includes(type))
        if (image) addImage(image, currentEditor.current)
        else setError('Use a PNG or JPEG image.')
        return true
      },
    },
    onCreate({ editor: report }) {
      currentEditor.current = report
      const legacy = doc.getText('body').toString()
      const migration = doc.getMap('reportMetadata')
      if (legacy && !migration.has('legacyImported')) {
        doc.transact(() => {
          if (report.isEmpty) report.commands.setContent({
            type: 'doc',
            content: legacy.split('\n').map((line) => ({
              type: 'paragraph',
              ...(line ? { content: [{ type: 'text', text: line }] } : {}),
            })),
          })
          migration.set('legacyImported', true)
        })
      }
    },
  }, [doc])

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      heading: current?.isActive('heading', { level: 1 }),
      bold: current?.isActive('bold'),
      italic: current?.isActive('italic'),
      list: current?.isActive('bulletList'),
    }),
  })

  function addImage(file, target = editor) {
    if (!target || !file) return
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 500 * 1024) {
      setError('Choose a PNG or JPEG image up to 500 KB.')
      return
    }
    setError('')
    const reader = new FileReader()
    reader.onerror = () => setError('Unable to read this image.')
    reader.onload = () => {
      if (!target.isDestroyed) target.chain().focus().setImage({ src: reader.result, alt: file.name }).run()
    }
    reader.readAsDataURL(file)
  }

  async function downloadReport() {
    if (!editor || exporting) return
    setError('')
    setExporting(true)
    try {
      const snapshot = editor.getJSON()
      const { downloadTeamReport } = await import('./exportTeamReport')
      await downloadTeamReport(snapshot, name)
    } catch {
      setError('Unable to export this report as a Word document.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <p className="fl-report-help">Open Files in another tab in this browser to edit the same report together.</p>
      <div className="fl-report-toolbar" role="group" aria-label="Report formatting">
        <button type="button" disabled={!editor} aria-pressed={active?.heading ?? false}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>Heading</button>
        <button type="button" disabled={!editor} aria-pressed={active?.bold ?? false}
          onClick={() => editor.chain().focus().toggleBold().run()}>Bold</button>
        <button type="button" disabled={!editor} aria-pressed={active?.italic ?? false}
          onClick={() => editor.chain().focus().toggleItalic().run()}>Italic</button>
        <button type="button" disabled={!editor} aria-pressed={active?.list ?? false}
          onClick={() => editor.chain().focus().toggleBulletList().run()}>Bullet list</button>
        <button type="button" disabled={!editor} onClick={() => picker.current.click()}>Insert image</button>
        <input ref={picker} hidden type="file" accept="image/png,image/jpeg" onChange={(event) => {
          addImage(event.currentTarget.files[0])
          event.currentTarget.value = ''
        }} />
      </div>
      <EditorContent editor={editor} className="fl-report-content" onDragStartCapture={(event) => {
        if (!(event.target instanceof Element)) return
        const block = event.target.closest('[data-resize-container][data-node="image"]')
        if (!block) return
        if (event.target.closest('[data-resize-handle]') || block.dataset.resizeState === 'true') {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        const image = block.querySelector('img')
        if (image?.complete && image.naturalWidth) {
          const bounds = image.getBoundingClientRect()
          const x = Math.max(0, Math.min(bounds.width, event.clientX - bounds.left))
          const y = Math.max(0, Math.min(bounds.height, event.clientY - bounds.top))
          event.dataTransfer.setDragImage(image, x, y)
        }
      }} />
      {error && <p role="alert">{error}</p>}
      <footer className="fl-report-footer">
        <span role="status">{status}</span>
        <div>
          <button type="button" disabled={!editor || exporting} onClick={downloadReport}>
            {exporting ? 'Exporting…' : 'Download Word (.docx)'}
          </button>
          <button className="fl-primary" type="button" onClick={onClose}>Done</button>
        </div>
      </footer>
    </>
  )
}

function ReportEditor({ storageKey, onClose, name }) {
  const [doc, setDoc] = useState(null)
  const [status, setStatus] = useState('Loading report…')

  useEffect(() => {
    const report = new Y.Doc()
    let active = true
    let deleted = false

    function persist(snapshot) {
      const next = encodeReport(report)
      if (next !== snapshot) localStorage.setItem(storageKey, next)
      setStatus('Saved in this browser')
    }

    function save(_update, origin) {
      if (origin === 'storage' || deleted) return
      try {
        const snapshot = readReport(storageKey)
        if (!snapshot) {
          deleted = true
          setStatus('This report was deleted. You can download a copy of your open draft.')
          return
        }
        mergeReport(report, snapshot)
        persist(snapshot)
      } catch {
        setStatus('Storage is full or unavailable. Download the report to keep your changes.')
      }
    }

    function receive(event) {
      if (event.key !== storageKey || event.storageArea !== localStorage || deleted) return
      if (event.newValue === null) {
        deleted = true
        setStatus('This report was deleted. You can download a copy of your open draft.')
        return
      }
      try {
        const snapshot = readReport(storageKey)
        mergeReport(report, event.newValue)
        mergeReport(report, snapshot)
        persist(snapshot)
      } catch {
        setStatus('Unable to sync changes in this browser.')
      }
    }

    queueMicrotask(() => {
      if (!active) return
      try {
        const snapshot = readReport(storageKey)
        if (!snapshot) {
          setStatus('This report is no longer available.')
          return
        }
        mergeReport(report, snapshot)
        persist(snapshot)
        report.on('update', save)
        window.addEventListener('storage', receive)
        setDoc(report)
      } catch {
        setStatus('Unable to load the saved report.')
      }
    })

    return () => {
      active = false
      window.removeEventListener('storage', receive)
      report.off('update', save)
      report.destroy()
    }
  }, [storageKey])

  return doc ? <ReportWorkspace doc={doc} status={status} name={name} onClose={onClose} /> : <p role="status">{status}</p>
}

export function TeamReportPreview({ storageKey }) {
  const [content] = useState(() => {
    try {
      return savedTeamReport(storageKey)
    } catch {
      return null
    }
  })
  const editor = useEditor({
    extensions: [StarterKit, Image.configure({ allowBase64: true })],
    content: content ?? undefined,
    editable: false,
  })

  return content
    ? <EditorContent editor={editor} className="fl-report-content" />
    : <p role="status">Report preview unavailable.</p>
}

export default function TeamReport() {
  const { project } = useWorkspace()
  const navigate = useNavigate()
  const { reportId } = useParams()
  const storageKey = project ? teamReportKey(project, reportId) : null
  const name = storageKey ? reportMetadata(storageKey).name : 'Team report'

  return (
    <div className="collab-dashboard files-page">
      <AppHeader showProjectNavigation />
      <main className="fl-main">
        <div className="fl-content fl-report-page">
          <Link to="/files" className="fl-report-back">← Files</Link>
          <header className="fl-header"><h1>{name}</h1></header>
          {storageKey ? (
            <ReportEditor key={storageKey} storageKey={storageKey} name={name} onClose={() => navigate('/files')} />
          ) : (
            <p>Open a project to access its team report.</p>
          )}
        </div>
      </main>
    </div>
  )
}
