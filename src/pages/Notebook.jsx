import { useEffect, useRef, useState } from 'react'
import AppHeader from '../components/AppHeader'
import SketchEditor from '../components/SketchEditor'
import CadAttachment from '../components/CadAttachment'
import { getStudentName, displayStudentName } from '../components/studentIdentity'
import { useWorkspace } from '../components/WorkspaceData'
import uploadIcon from '../assets/notebook/upload-cloud.svg'
import searchIcon from '../assets/notebook/Search.svg'
import plusIcon from '../assets/notebook/Plus.svg'
import globeIcon from '../assets/notebook/Globe.svg'
import lockIcon from '../assets/notebook/Lock.svg'
import relatedIcon from '../assets/notebook/Ellipse.svg'
import timelineIcon from '../assets/notebook/TimelineMarker.svg'

const scopes = [{ name: 'Shared', icon: globeIcon }, { name: 'Personal', icon: lockIcon }]
const dateFormat = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' })
const dateLabel = (value) => dateFormat.format(new Date(value))

function downloadAttachment(file, name = file.name) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const cadExtensions = ['step', 'stp', 'stl', 'dwg', 'dxf', 'sldprt', 'sldasm', 'ipt', 'iam', 'f3d', '3dm', 'iges', 'igs', 'obj']
const designExtensions = [...cadExtensions, 'cad', 'kicad_sch', 'kicad_pcb']
const attachmentAccept = ['application/pdf', '.pdf', 'image/*', ...designExtensions.map((extension) => `.${extension}`)].join(',')

function isNotebookPdf(file) {
  return Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)))
}

function isNotebookImage(file) {
  return Boolean(file && (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name)))
}

function isPrintout(file) {
  return Boolean(file && (file.notebookPrintout || / [–-] annotated\.png$/i.test(file.name)))
}

function NotebookImage({ file, name, children }) {
  const image = useRef(null)
  const link = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const img = image.current
    const anchor = link.current
    img.src = url
    anchor.href = url
    return () => {
      img.removeAttribute('src')
      anchor.removeAttribute('href')
      URL.revokeObjectURL(url)
    }
  }, [file])

  return (
    <figure className={`nb-image-preview${isPrintout(file) ? ' nb-printout-preview' : ''}`}>
      <a ref={link} target="_blank" rel="noopener noreferrer" hidden={failed}
        aria-label={`Open full-size image for viewing or printing: ${name} (opens in a new tab)`}>
        <img ref={image} alt={name} onError={() => setFailed(true)} />
      </a>
      {failed && <p role="status">Image preview unavailable. You can download the original file below.</p>}
      <figcaption>{name}{children || (!failed && !isPrintout(file) && <small>Open image to view full size or print</small>)}</figcaption>
    </figure>
  )
}

function AttachmentImages({ attachments = [], compact = false, onReplace }) {
  const { files } = useWorkspace()
  const previews = attachments.flatMap((attachment, index) => {
    const record = attachment.fileId ? files.find(({ id }) => id === attachment.fileId) : null
    const file = attachment.fileId ? record?.file : attachment
    return isNotebookImage(file)
      ? [{ key: attachment.fileId ?? index, file, index, name: record?.name ?? attachment.name }] : []
  })
  if (!previews.length) return null
  return (
    <div className={`nb-image-gallery${compact ? ' nb-image-gallery-compact' : ''}`} aria-label="Attached images">
      {previews.map(({ key, file, name, index }) => (
        <NotebookImage key={key} file={file} name={name}>
          {onReplace && isPrintout(file) && (
            <SketchEditor key={file.lastModified} printoutFile={file} onAdd={(image) => onReplace(index, image)} />
          )}
        </NotebookImage>
      ))}
    </div>
  )
}

const noteSections = [
  { id: 'decision', title: 'Decision Made', hint: 'What did you choose, and why?' },
  { id: 'assumptions', title: 'Assumptions & Constraints', hint: 'List assumptions and design limits.' },
  { id: 'calculations', title: 'Calculations', hint: 'Include the formula, inputs, units and result.' },
  { id: 'observations', title: 'Test & Observations', hint: 'Describe test conditions, expected results and what you measured.' },
  { id: 'questions', title: 'Open Questions', hint: 'What still needs to be answered?' },
  { id: 'related-task', title: 'Related Task', reference: 'task' },
  { id: 'related-channel', title: 'Related Channel', reference: 'channel' },
  { id: 'next', title: 'Next Steps', hint: 'What should the team do next?' },
]

function readRecords(key) {
  try {
    const records = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

function PdfDrawingPreview({ file, name }) {
  const container = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const host = container.current
    let active = true
    let task
    async function load() {
      try {
        const { openPdfPrintout, renderPdfPrintout } = await import('../components/pdfPrintout')
        if (!active) return
        task = await openPdfPrintout(file)
        if (!active) {
          await task.destroy()
          return
        }
        const pdf = await task.promise
        const canvas = await renderPdfPrintout(pdf, 1)
        if (!active) return
        canvas.setAttribute('role', 'img')
        canvas.setAttribute('aria-label', `First page of ${name}`)
        host.append(canvas)
      } catch {
        if (active) setFailed(true)
      }
    }
    void load()
    return () => {
      active = false
      host.replaceChildren()
      void task?.destroy().catch(() => {})
    }
  }, [file, name])

  return (
    <div className="nb-pdf-drawing">
      <div ref={container} />
      {failed && <p>PDF preview unavailable.</p>}
    </div>
  )
}

function EntryAttachments({ attachments = [], featured = false, previewFileId, onPreviewChange, linkedPreviews, onLinkPreview, onBrowse, onDropFiles }) {
  const { files } = useWorkspace()
  const drawings = attachments.map((attachment, index) => {
    const record = attachment.fileId ? files.find(({ id }) => id === attachment.fileId) : null
    return {
      key: attachment.fileId ?? index,
      attachment,
      file: attachment.fileId ? record?.file : attachment,
      name: record?.name ?? attachment.name,
    }
  })
  const thumbnails = drawings.filter(({ file }) => isNotebookImage(file) || isNotebookPdf(file))
  const first = thumbnails.find(({ file }) => isPrintout(file)) ?? thumbnails[0] ?? drawings[0]
  const active = drawings.find(({ attachment }) => previewFileId && attachment.fileId === previewFileId) ?? first
  const visible = featured && active ? [active] : drawings

  return (
    <section className="nb-drawing-panel" aria-label={featured ? 'Attachment preview' : 'Attachments'}>
      {featured && (
        <div className="nb-preview-heading">
          <h3>Attachment Preview</h3>
          {onPreviewChange && drawings.length > 1 && (
            <select aria-label="Choose attachment to preview"
              value={active?.attachment.fileId ?? ''}
              onChange={(event) => onPreviewChange(event.target.value)}>
              {drawings.map(({ key, attachment, name }) => (
                <option key={key} value={attachment.fileId}>{name}</option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className={featured ? undefined : 'nb-attachment-cards'}>
        {visible.map(({ key, attachment, file, name }) => {
          const fileId = attachment.fileId
          const isDesignFile = Boolean(file && designExtensions.includes(file.name.split('.').pop().toLowerCase()))
          const linked = isDesignFile && thumbnails.find(
            ({ attachment: candidate }) => candidate.fileId === linkedPreviews?.[fileId],
          )
          const preview = linked?.file ?? file
          const previewName = linked?.name ?? name

          return (
            <div className="nb-drawing-item" key={key}>
              {isNotebookImage(preview) && <NotebookImage file={preview} name={previewName} />}
              {isNotebookPdf(preview) && <PdfDrawingPreview key={linked?.key ?? key} file={preview} name={previewName} />}
              {linked && <p className="nb-attachment-help">Preview linked to {linked.name}</p>}
              <button className="nb-text-button" type="button" disabled={!file}
                onClick={() => downloadAttachment(file, name)}>
                {isNotebookImage(file) ? 'Download image' : name}{!file && ' (file unavailable)'}
              </button>
              <CadAttachment attachment={attachment} />
              {isDesignFile && fileId && onLinkPreview && (
                <label className="nb-cad-linked-preview">
                  Linked preview
                  <select aria-label={`Linked preview for ${name}`} value={linked?.attachment.fileId ?? ''}
                    disabled={!thumbnails.length}
                    onChange={(event) => onLinkPreview(fileId, event.target.value)}>
                    <option value="">No linked preview</option>
                    {thumbnails.filter(({ attachment }) => attachment.fileId).map(({ attachment, name }) => (
                      <option key={attachment.fileId} value={attachment.fileId}>{name}</option>
                    ))}
                  </select>
                  {!thumbnails.length && <small>Add a PDF or image to this note to link a preview.</small>}
                </label>
              )}
            </div>
          )
        })}
        {onBrowse && (
          <button className="nb-drop nb-attachment-card-drop" type="button" onClick={onBrowse}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              onDropFiles(Array.from(event.dataTransfer.files))
            }}>
            <img src={uploadIcon} alt="" />
            <span><strong>Drop files here or browse</strong><small>PDFs, images and design files</small></span>
          </button>
        )}
      </div>
    </section>
  )
}

function EntryBody({ entry, onPreviewChange }) {
  return (
    <div className="nb-body" data-has-drawings={Boolean(entry.attachments?.length)}>
      <div className="nb-document-panel">
        <p>{entry.summary}</p>
        {entry.sections?.map(({ id, text }) => (
          <section key={id}>
            <h3>{noteSections.find((option) => option.id === id)?.title ?? id}</h3>
            <p>{text}</p>
          </section>
        ))}
        {(entry.evidence || entry.sources) && (
          <section>
            <h3>Basis / Evidence</h3>
            {entry.evidence && <p>{entry.evidence}</p>}
            {entry.sources && <small>Sources · {entry.sources}</small>}
          </section>
        )}
        {entry.impact.length > 0 && (
          <section>
            <h3>Impact</h3>
            <ul>{entry.impact.map((line, index) => <li key={index}>{line}</li>)}</ul>
          </section>
        )}
        {entry.status && <section><h3>Status</h3><p>{entry.status}</p></section>}
        {entry.related.length > 0 && (
          <section>
            <h3>Related Work</h3>
            <ul className="nb-related">
              {entry.related.map((line, index) => (
                <li key={index}><span><img src={relatedIcon} alt="" /></span>{line}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {entry.attachments?.length > 0 && (
        <EntryAttachments attachments={entry.attachments} featured
          previewFileId={entry.previewFileId} onPreviewChange={onPreviewChange} linkedPreviews={entry.linkedPreviews} />
      )}
    </div>
  )
}

export default function Notebook() {
  const [references] = useState(() => ({
    task: readRecords('collabeng.projectTasks')
      .filter((task) => task?.id && typeof task.title === 'string')
      .map(({ id, title }) => ({ id: String(id), label: title })),
    channel: readRecords('collabeng.channels')
      .filter((channel) => typeof channel === 'string' && channel)
      .map((channel) => ({ id: channel, label: `# ${channel}` })),
  }))
  const [sections, setSections] = useState([])
  const availableSections = noteSections.filter(({ id }) => !sections.some((section) => section.id === id))
  const { entries, setEntries, files, registerFiles, recordActivity, removeActivity } = useWorkspace()
  const [notesOpen, setNotesOpen] = useState(() =>
    typeof window === 'undefined' || !window.matchMedia('(max-width: 640px)').matches,
  )
  const [scope, setScope] = useState('Shared')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [entryTab, setEntryTab] = useState('document')
  const attachmentInput = useRef(null)
  const [error, setError] = useState('')
  const [visibility, setVisibility] = useState('Shared')
  const [attachments, setAttachments] = useState([])
  const [attachmentError, setAttachmentError] = useState('')
  const titleInput = useRef(null)

  useEffect(() => {
    if (editorOpen) titleInput.current?.focus()
  }, [editorOpen])

  const search = query.trim().toLowerCase()
  const visible = entries.filter((entry) => {
    if (!search) return entry.scope === scope

    const searchableText = [
      entry.title,
      entry.summary,
      entry.author,
      entry.category,
      entry.evidence,
      entry.sources,
      entry.status,
      ...(entry.impact ?? []),
      ...(entry.related ?? []),
      ...(entry.sections ?? []).map(({ id, text }) =>
        `${noteSections.find((section) => section.id === id)?.title ?? ''} ${text}`,
      ),
      ...(entry.attachments ?? []).map((attachment) => files.find(({ id }) => id === attachment.fileId)?.name ?? attachment.name),
    ]

    return searchableText.some((value) => value?.toLowerCase().includes(search))
  })
  const selected = visible.find(({ id }) => id === selectedId) ?? visible[0]

  function openEditor(entry = null) {
    setEditing(entry)
    setSections(entry?.sections ?? [])
    setError('')
    setVisibility(entry?.scope ?? scope)
    setAttachments(entry?.attachments ?? [])
    setAttachmentError('')
    setEditorOpen(true)
  }

  function addAttachments(files) {
    const selectedFiles = Array.from(files)
    if (selectedFiles.length === 0) return
    const accepted = selectedFiles.filter((file) =>
      isNotebookImage(file) || isNotebookPdf(file)
        || designExtensions.includes(file.name.split('.').pop().toLowerCase()),
    )
    setAttachmentError(accepted.length < selectedFiles.length ? 'Attach an image, PDF, or supported design file.' : '')
    setAttachments((previous) => [...previous, ...accepted])
  }

  function addToSelectedNote(picked) {
    if (!selected || !picked.length) return
    openEditor(selected)
    addAttachments(picked)
  }

  function linkAttachmentPreview(sourceId, targetId) {
    setEntries((previous) => previous.map((entry) => {
      if (entry.id !== selected.id) return entry
      const linkedPreviews = { ...entry.linkedPreviews }
      if (targetId) linkedPreviews[sourceId] = targetId
      else delete linkedPreviews[sourceId]
      return { ...entry, linkedPreviews }
    }))
  }

  function saveEntry(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const text = (name) => values[name].trim()

    if (!text('title') || !text('summary')) {
      setError('Enter a title and notes.')
      return
    }

    const author = getStudentName()
    const now = new Date().toISOString()
    const entryId = editing?.id ?? crypto.randomUUID()
    const savedAttachments = registerFiles(attachments, { kind: 'notebook', id: entryId })
    const previewFileId = savedAttachments.find(({ fileId }) => fileId === editing?.previewFileId)?.fileId
    const attachmentIds = new Set(savedAttachments.map(({ fileId }) => fileId))
    const linkedPreviews = Object.fromEntries(Object.entries(editing?.linkedPreviews ?? {}).filter(
      ([source, target]) => attachmentIds.has(source) && attachmentIds.has(target),
    ))
    const entry = {
      id: entryId,
      scope: visibility,
      category: editing?.category ?? 'Note',
      attachments: savedAttachments,
      previewFileId,
      linkedPreviews,
      title: text('title'),
      summary: text('summary'),
      sections: sections.map((section) => ({ ...section, text: section.text.trim() }))
        .filter((section) => section.text),
      evidence: editing?.evidence ?? '',
      sources: editing?.sources ?? '',
      impact: editing?.impact ?? [],
      status: editing?.status ?? '',
      related: editing?.related ?? [],
      author: editing ? displayStudentName(editing.author, editing.authorId) : author,
      authorId: editing ? editing.authorId : sessionStorage.getItem('currentStudentId'),
      createdAt: editing?.createdAt ?? now,
      editedBy: editing ? author : null,
      editedById: editing ? sessionStorage.getItem('currentStudentId') : null,
      updatedAt: now,
      version: (editing?.version ?? 0) + 1,
      history: [],
    }
    if (editing) {
      const { history, ...snapshot } = editing
      entry.history = [snapshot, ...history]
    }

    setEntries((previous) => editing
      ? previous.map((item) => item.id === entry.id ? entry : item)
      : [entry, ...previous])
    if (entry.scope === 'Shared') {
      let kind = 'note-created'
      if (editing) kind = editing.scope === 'Personal' ? 'note-published' : 'note-updated'
      recordActivity({
        id: crypto.randomUUID(),
        kind,
        targetId: entry.id,
        title: entry.title,
        occurredAt: now,
      })
    } else if (editing?.scope === 'Shared') {
      removeActivity('note', entry.id)
    }
    setScope(entry.scope)
    setSelectedId(entry.id)
    setEntryTab('document')
    setQuery('')
    setEditorOpen(false)
  }

  function publishNote(note) {
    if (note.scope !== 'Personal') return
    registerFiles(note.attachments ?? [], { kind: 'notebook', id: note.id })

    setEntries((previous) => previous.map((entry) =>
      entry.id === note.id && entry.scope === 'Personal'
        ? { ...entry, scope: 'Shared' }
        : entry,
    ))
    recordActivity({
      id: crypto.randomUUID(),
      kind: 'note-published',
      targetId: note.id,
      title: note.title,
      occurredAt: new Date().toISOString(),
    })
    setScope('Shared')
    setSelectedId(note.id)
    setEntryTab('document')
    setQuery('')
  }

  return (
    <div className="collab-dashboard notebook-page">
      <AppHeader showProjectNavigation />
      <main className="nb-main" aria-label="Notebook">
        <div className="nb-toolbar">
          <div className="nb-scopes" role="group" aria-label="Entry visibility">
            {scopes.map(({ name, icon }) => (
              <button key={name} type="button" aria-pressed={scope === name} disabled={editorOpen} onClick={() => {
                setScope(name)
                setSelectedId(null)
                setEntryTab('document')
              }}>
                <img src={icon} alt="" />{name}
              </button>
            ))}
          </div>
          <div className="nb-controls">
            <label className="nb-search">
              <img src={searchIcon} alt="" />
              <input type="search" aria-label="Search entries" placeholder="Search entries…"
                value={query} disabled={editorOpen} onChange={(event) => {
                  setQuery(event.target.value)
                  setEntryTab('document')
                }} />
            </label>
            <button className="nb-primary" type="button" disabled={editorOpen} onClick={() => openEditor()}>
              <img src={plusIcon} alt="" /> New Note
            </button>
          </div>
        </div>

        <div className="nb-grid" data-notes-open={notesOpen}>
          <aside className="nb-list" aria-label="Notes">
            <div className="nb-list-heading">
              <h2 hidden={!notesOpen}>Notes</h2>
              <button className="nb-secondary nb-notes-toggle" type="button"
                aria-expanded={notesOpen} aria-controls="nb-notes-panel"
                onClick={() => setNotesOpen((open) => !open)}>
                {notesOpen ? 'Hide note list' : 'Show note list'}
              </button>
            </div>
            <div id="nb-notes-panel" hidden={!notesOpen}>
              {visible.length === 0 && <p className="nb-muted">{search ? 'No matching notes.' : 'No notes yet.'}</p>}
              {visible.map((entry) => (
                <button key={entry.id} type="button" aria-pressed={!editorOpen && selected?.id === entry.id} disabled={editorOpen} onClick={() => {
                  setSelectedId(entry.id)
                  setEntryTab('document')
                }}>
                  <time dateTime={entry.createdAt}>{dateLabel(entry.createdAt)}</time>
                  <strong>{entry.title}</strong>
                  <span className="nb-entry-category">{entry.category}</span>
                  <span>{displayStudentName(entry.author, entry.authorId)}{search && ` · ${entry.scope}`}</span>
                </button>
              ))}
            </div>
          </aside>

          <section className="nb-detail" aria-label={editorOpen ? 'Notebook editor' : 'Entry details'}>
            {editorOpen ? (
              <form className="nb-inline-editor" onSubmit={saveEntry}>
                <h2 id="nb-editor-title">{editing ? 'Edit Note' : 'New Note'}</h2>
                <label>Title
                  <input ref={titleInput} name="title" defaultValue={editing?.title ?? ''} required placeholder="" />
                </label>
                <label>Notes
                  <textarea name="summary" defaultValue={editing?.summary ?? ''} required placeholder="" />
                </label>

                <div className="nb-note-sections">
                  {sections.map(({ id, text, recordId }) => {
                    const option = noteSections.find((item) => item.id === id)
                    if (!option) return null

                    const records = references[option.reference]
                    const selectedRecord = recordId ?? ''
                    const missingRecord = selectedRecord && !records?.some((record) => record.id === selectedRecord)

                    return (
                      <section className="nb-note-section" key={id}>
                        <div>
                          <label htmlFor={`nb-section-${id}`}>{option.title}</label>
                          <button className="nb-text-button" type="button" aria-label={`Remove ${option.title}`}
                            onClick={() => setSections((previous) => previous.filter((item) => item.id !== id))}>
                            Remove
                          </button>
                        </div>
                        {records ? (
                          <select className="nb-reference-select" id={`nb-section-${id}`} value={selectedRecord}
                            onChange={(event) => {
                              const value = event.target.value
                              const record = records.find((item) => item.id === value)
                              setSections((previous) => previous.map((item) =>
                                item.id === id ? { ...item, recordId: value, text: record?.label ?? '' } : item,
                              ))
                            }}>
                            <option value="">{records.length ? `Select a ${option.reference}` : `No ${option.reference}s available`}</option>
                            {missingRecord && <option value={selectedRecord}>{text}</option>}
                            {records.map((record) => <option key={record.id} value={record.id}>{record.label}</option>)}
                          </select>
                        ) : (
                          <textarea id={`nb-section-${id}`} rows={3} placeholder={option.hint} value={text}
                            onChange={(event) => {
                              const value = event.target.value
                              setSections((previous) => previous.map((item) =>
                                item.id === id ? { ...item, text: value } : item,
                              ))
                            }} />
                        )}
                      </section>
                    )
                  })}
                  <select className="nb-add-section" aria-label="Add section" value=""
                    disabled={availableSections.length === 0}
                    onChange={(event) => {
                      const id = event.target.value
                      setSections((previous) => [...previous, { id, text: '' }])
                    }}>
                    <option value="" disabled>+ Add section</option>
                    {availableSections.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                  </select>
                </div>

                <div className="nb-attachments">
                  <div className="nb-attachment-tools">
                    <label className="nb-drop-label" htmlFor="nb-attachment-input">Sketches & Attachments</label>
                    <SketchEditor onAdd={(file) => setAttachments((previous) => [...previous, file])} />
                  </div>
                  <AttachmentImages attachments={attachments} compact onReplace={(index, image) => {
                    setAttachments((previous) => previous.map((item, position) => position === index ? image : item))
                  }} />
                  {attachments.length > 0 && (
                    <ul>
                      {attachments.map((attachment, index) => {
                        const record = attachment.fileId ? files.find(({ id }) => id === attachment.fileId) : null
                        const file = attachment.fileId ? record?.file : attachment
                        const name = record?.name ?? attachment.name
                        return (
                          <li key={index} className={isNotebookPdf(file) ? 'nb-pdf-attachment' : undefined}>
                            <span>{name}</span>
                            {isNotebookPdf(file) && (
                              <SketchEditor pdfFile={file} onAdd={(image) => setAttachments((previous) => [...previous, image])} />
                            )}
                            <CadAttachment attachment={attachment} />
                            <button className="nb-text-button" type="button" aria-label={`Remove ${name}`}
                              onClick={() => setAttachments((previous) => previous.filter((_, item) => item !== index))}>
                              Remove
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <label className="nb-drop"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault()
                      addAttachments(event.dataTransfer.files)
                    }}>
                    <img src={uploadIcon} alt="" />
                    <span><strong>Drop sketches, PDFs or design files here</strong><small>or click to browse from your computer</small></span>
                    <input id="nb-attachment-input" type="file" multiple accept={attachmentAccept}
                      onChange={(event) => {
                        addAttachments(event.currentTarget.files)
                        event.currentTarget.value = ''
                      }} />
                  </label>
                  <small className="nb-attachment-help">Insert a PDF printout to mark up a drawing or schematic inside your note. STEP, IGES, STL and OBJ support 3D preview.</small>
                  {attachmentError && <p role="alert">{attachmentError}</p>}
                </div>

                <fieldset className="nb-visibility">
                  <legend>Visibility</legend>
                  <div>
                    {scopes.map(({ name }) => (
                      <label key={name}>
                        <input type="radio" name="visibility" value={name} checked={visibility === name}
                          onChange={() => setVisibility(name)} />
                        <span>{name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {error && <p role="alert">{error}</p>}
                <div className="nb-editor-actions">
                  <button className="nb-secondary" type="button" onClick={() => setEditorOpen(false)}>Cancel</button>
                  <button className="nb-primary" type="submit">Save</button>
                </div>
              </form>
            ) : selected ? (
              <>
                <header className="nb-entry-heading">
                  <div className="nb-entry-meta">
                    <span><strong>{selected.category}</strong> · {dateLabel(selected.createdAt)}</span>
                    <span>V{selected.version} · <strong>{selected.scope}</strong></span>
                  </div>
                  <div className="nb-entry-title">
                    <h2>{selected.title}</h2>
                    <div className="nb-entry-actions">
                      <button className="nb-secondary" type="button" onClick={() => attachmentInput.current.click()}>Add attachment</button>
                      <input ref={attachmentInput} type="file" hidden multiple accept={attachmentAccept}
                        onChange={(event) => {
                          const picked = Array.from(event.currentTarget.files)
                          event.currentTarget.value = ''
                          addToSelectedNote(picked)
                        }} />
                      <button className="nb-secondary" type="button" onClick={() => openEditor(selected)}>Edit</button>
                    </div>
                  </div>
                  <p>Created by <strong>{displayStudentName(selected.author, selected.authorId)}</strong> · {dateLabel(selected.createdAt)}
                    {selected.editedBy && <> · Edited by <strong>{displayStudentName(selected.editedBy, selected.editedById)}</strong> · {dateLabel(selected.updatedAt)}</>}
                  </p>
                  {selected.scope === 'Personal' && (
                    <div className="nb-publish-action">
                      <button className="nb-primary" type="button" onClick={() => publishNote(selected)}>
                        Publish to Shared Notebook
                      </button>
                    </div>
                  )}
                </header>
                <nav className="nb-entry-tabs" aria-label="Notebook entry views">
                  {[
                    ['document', 'Document'],
                    ['attachments', `Attachments${selected.attachments?.length ? ` · ${selected.attachments.length}` : ''}`],
                    ['history', 'Revision history'],
                  ].map(([id, label]) => (
                    <button key={id} type="button" aria-current={entryTab === id ? 'page' : undefined}
                      onClick={() => setEntryTab(id)}>{label}</button>
                  ))}
                </nav>
                {entryTab === 'document' && (
                  <EntryBody entry={selected} onPreviewChange={(fileId) => {
                    setEntries((previous) => previous.map((entry) => (
                      entry.id === selected.id ? { ...entry, previewFileId: fileId } : entry
                    )))
                  }} />
                )}
                {entryTab === 'attachments' && (
                  <EntryAttachments attachments={selected.attachments} linkedPreviews={selected.linkedPreviews}
                    onLinkPreview={linkAttachmentPreview} onBrowse={() => attachmentInput.current.click()} onDropFiles={addToSelectedNote} />
                )}
                {entryTab === 'history' && (
                  <section className="nb-history" aria-label="Previous versions">
                    {selected.history.length === 0 && <p className="nb-muted">No previous versions yet.</p>}
                    {selected.history.map((version) => (
                      <details key={version.version}>
                        <summary><img src={timelineIcon} alt="" /> V{version.version} · {dateLabel(version.updatedAt)} · {version.title}</summary>
                        <EntryBody entry={version} />
                      </details>
                    ))}
                  </section>
                )}
              </>
            ) : <p className="nb-muted">Create or select a note to view its details.</p>}
          </section>
        </div>
      </main>

    </div>
  )
}
