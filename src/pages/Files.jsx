import { useRef, useState, useSyncExternalStore } from 'react'
import FilePreview from '../components/FilePreview'
import { filePreviewKind } from '../components/filePreviewKind'
import { Link, useNavigate } from 'react-router-dom'
import { createTeamReport, deleteReport, reportLibrarySnapshot, savedTeamReport, updateReportMetadata } from '../components/teamReportStorage'
import { TeamReportPreview } from '../components/TeamReport'
import AppHeader from '../components/AppHeader'
import { displayStudentName, getStudentName } from '../components/studentIdentity'
import { readSharedDocuments, sharedDocumentsKey, useWorkspace } from '../components/WorkspaceData'

const taskStorageKey = 'collabeng.projectTasks'

function readProjectTasks() {
  try {
    const tasks = JSON.parse(sessionStorage.getItem(taskStorageKey) ?? '[]')
    return Array.isArray(tasks) ? tasks : []
  } catch {
    return []
  }
}


const dateFormat = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' })

function FileBadge({ entry }) {
  return <span className="fl-badge" data-type={entry.type} aria-hidden="true">{entry.extension}</span>
}

function download({ file, name }) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FileLinkSelect({ records, value, onChange }) {
  const unavailable = Boolean(value && !records.some((record) => record.value === value))

  return (
    <label className="fl-task-link">
      Linked to
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">No link</option>
        {unavailable && <option value={value} disabled>Link unavailable</option>}
        {['Task', 'Notebook'].map((type) => (
          <optgroup key={type} label={type}>
            {records.filter((record) => record.type === type).map((record) => (
              <option key={record.value} value={record.value}>{record.label}</option>
            ))}
          </optgroup>
        ))}
      </select>
      {records.length === 0 && <small>No tasks or shared notebook notes available.</small>}
    </label>
  )
}

function fileLinkValue(entry) {
  if (entry.notebookId) return `notebook:${entry.notebookId}`
  return entry.taskId ? `task:${entry.taskId}` : ''
}

function googleDocsUrl(value) {
  try {
    const url = new URL(value)
    if (url.origin !== 'https://docs.google.com' || url.username || url.password) return null
    const document = url.pathname.match(/^\/document\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:edit|view|preview))?\/?$/)
    return document ? `https://docs.google.com/document/d/${document[1]}/edit` : null
  } catch {
    return null
  }
}

function teamDocumentLink(value) {
  const googleUrl = googleDocsUrl(value)
  if (googleUrl) return { url: googleUrl, provider: 'google' }

  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null
    const sharePoint = /^[a-z0-9-]+\.sharepoint\.com$/.test(url.hostname)
    const siteFile = /^\/(?:sites|teams|personal)\/[^/]+\/.+/i
    const sharingToken = /^\/:w:\/[a-z]\/.+/i
    const oneDrive = url.hostname === '1drv.ms' && /^\/w\/.+/i.test(url.pathname)
      || url.hostname === 'onedrive.live.com' && (url.searchParams.has('id') || url.searchParams.has('resid'))
    if (sharePoint && (siteFile.test(url.pathname) || sharingToken.test(url.pathname)) || oneDrive) {
      return { url: url.href, provider: oneDrive ? 'onedrive' : 'sharepoint' }
    }
    return null
  } catch {
    return null
  }
}

const documentProviders = { sharepoint: 'SharePoint', onedrive: 'OneDrive', google: 'Google Docs' }

function SharedDocuments({ storageKey, studentId, hasUploads, dialog }) {
  const [documents, setDocuments] = useState(() => readSharedDocuments(storageKey))
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')

  function saveDocuments(next) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next))
      setDocuments(next)
      setError('')
      return true
    } catch {
      setError('Unable to save changes in this browser tab.')
      return false
    }
  }

  function addDocument(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = data.get('name').trim()
    const link = teamDocumentLink(data.get('url'))
    if (!name || !link) {
      setError(!name ? 'Enter a report name.' : 'Use Copy link in SharePoint, OneDrive, or Google Docs and paste the full HTTPS link.')
      return
    }
    const existing = readSharedDocuments(storageKey)
    if (existing.some((document) => document.url === link.url)) {
      setError('This document is already linked.')
      return
    }
    if (saveDocuments([...existing, {
      id: crypto.randomUUID(),
      name,
      ...link,
      addedBy: getStudentName(studentId),
      addedAt: new Date().toISOString(),
    }])) dialog.current.close()
  }

  return (
    <>
      {!hasUploads && documents.length === 0 && <p>No deliverables yet.</p>}
      {documents.length > 0 && (
        <ul aria-label="Shared working documents">
          {documents.map(({ id, name, url, provider }) => (
            <li key={id} className="fl-deliverable-item">
              <a className="fl-deliverable-link" href={url} target="_blank" rel="noopener noreferrer"
                aria-label={`Open ${name} in ${documentProviders[provider] ?? 'Google Docs'} (new tab)`}>
                <span className="fl-badge fl-link-badge" aria-hidden="true">↗</span>
                <span className="fl-link-details">
                  <strong>{name}</strong>
                  <small>{documentProviders[provider] ?? 'Google Docs'}</small>
                </span>
              </a>
              <button type="button" className="fl-deliverable-remove"
                aria-label={`Remove ${name} from Deliverables`} onClick={() => {
                  const removed = saveDocuments(readSharedDocuments(storageKey).filter((document) => document.id !== id))
                  setListError(removed ? '' : 'Unable to remove the link in this browser tab.')
                }}>×</button>
            </li>
          ))}
        </ul>
      )}
      {listError && <p role="alert">{listError}</p>}
      <dialog className="fl-dialog" ref={dialog} aria-labelledby="fl-shared-title"
        onClose={(event) => {
          event.currentTarget.querySelector('form').reset()
          setError('')
        }}>
        <form onSubmit={addDocument}>
          <h2 id="fl-shared-title">Add shared document</h2>
          <label>Report name<input name="name" required maxLength={120} /></label>
          <label>Document link<input name="url" type="url" required /></label>
          <p>Paste a SharePoint, OneDrive, or Google Docs link. For team-owned storage, use your project’s SharePoint library. The link is saved in this browser tab.</p>
          {error && <p role="alert">{error}</p>}
          <div>
            <button type="button" onClick={() => { setError(''); dialog.current.close() }}>Cancel</button>
            <button type="submit" className="fl-primary">Add document</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

function subscribeToStorage(callback) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}

export default function Files() {
  const { sharedFiles: files, entries, messages, setFiles, registerFiles, removeActivity, project, studentId } = useWorkspace()
  const navigate = useNavigate()
  const reportDialog = useRef(null)
  const [reportError, setReportError] = useState('')
  const reportSnapshot = useSyncExternalStore(subscribeToStorage, () => reportLibrarySnapshot(project))
  const library = [...JSON.parse(reportSnapshot), ...files]

  function createReport(event) {
    event.preventDefault()
    const title = new FormData(event.currentTarget).get('title').trim()
    if (!title) {
      setReportError('Enter a report name.')
      return
    }
    try {
      const url = createTeamReport(project, title, getStudentName(studentId), studentId)
      reportDialog.current.close()
      navigate(url)
    } catch {
      setReportError('Unable to create this report in the browser.')
    }
  }

  const [fileError, setFileError] = useState('')
  const previewDialog = useRef(null)
  const [previewId, setPreviewId] = useState(null)
  const previewEntry = library.find(({ id }) => id === previewId)
  const linkedPreviews = new Map()
  for (const note of entries) {
    if (note.scope !== 'Shared') continue
    for (const [sourceId, targetId] of Object.entries(note.linkedPreviews ?? {})) {
      const target = files.find(({ id }) => id === targetId)
      if (target && ['pdf', 'image'].includes(filePreviewKind(target.file)) && !linkedPreviews.has(sourceId)) {
        linkedPreviews.set(sourceId, target)
      }
    }
  }

  function previewSource(entry) {
    return entry.isReport || filePreviewKind(entry.file) ? entry : linkedPreviews.get(entry.id)
  }

  const previewFile = previewEntry && previewSource(previewEntry)

  function openPreview(entry) {
    setFileError('')
    setPreviewId(entry.id)
    previewDialog.current.showModal()
  }

  const [pending, setPending] = useState([])
  const tasks = readProjectTasks()
  const links = [
    ...tasks.filter((task) => task?.id && typeof task.title === 'string').map(({ id, title }) => ({
      value: `task:${id}`, type: 'Task', label: `Task · ${title}`, taskId: id, notebookId: '',
    })),
    ...entries.filter((entry) => entry.scope === 'Shared').map(({ id, title }) => ({
      value: `notebook:${id}`, type: 'Notebook', label: `Notebook · ${title}`, taskId: '', notebookId: id,
    })),
  ]
  const [pendingLink, setPendingLink] = useState('')
  const [editedLink, setEditedLink] = useState('')
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [action, setAction] = useState(null)
  const [name, setName] = useState('')
  const [linkError, setLinkError] = useState('')
  const menu = useRef(null)
  const dialog = useRef(null)
  const active = library.find(({ id }) => id === activeId)
  const sharedDocumentDialog = useRef(null)
  const documentStorageKey = project ? sharedDocumentsKey(project, studentId) : null
  const deliverables = library.filter(({ deliverable }) => deliverable)
  const visible = library.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))

  function upload() {
    if (pending.length === 0) return
    const selectedLink = links.find(({ value }) => value === pendingLink)
    if (pendingLink && !selectedLink) {
      setLinkError('This link is unavailable. Choose another task or note.')
      return
    }
    setLinkError('')

    registerFiles(pending, null, {
      taskId: selectedLink?.taskId ?? '', notebookId: selectedLink?.notebookId ?? '',
      libraryUpload: true,
    })
    setPending([])
    setPendingLink('')
    setQuery('')
  }

  function showActions(event, id) {
    const panel = menu.current
    if (panel.matches(':popover-open') && activeId === id) {
      panel.hidePopover()
      return
    }
    setActiveId(id)
    const bounds = event.currentTarget.getBoundingClientRect()
    panel.style.left = `${Math.max(8, bounds.right - 216)}px`
    panel.style.top = `${Math.max(8, Math.min(bounds.bottom + 4, window.innerHeight - 240))}px`
    if (!panel.matches(':popover-open')) panel.showPopover()
  }

  async function downloadFile(entry) {
    setFileError('')
    try {
      if (entry.isReport) {
        const { downloadTeamReport } = await import('../components/exportTeamReport')
        await downloadTeamReport(savedTeamReport(entry.reportKey), entry.name)
      } else download(entry)
    } catch {
      setFileError('Unable to download this file.')
    }
  }

  function updateReportFile(entry, changes) {
    try {
      updateReportMetadata(entry.reportKey, changes)
      return true
    } catch {
      setFileError('Unable to save report changes in this browser.')
      return false
    }
  }

  function removeDeliverable(id) {
    const entry = library.find((item) => item.id === id)
    if (entry?.isReport) {
      updateReportFile(entry, { deliverable: false })
      return
    }
    // Remove the deliverable flag; keep the file and its notebook/message references.
    setFiles((previous) => previous.map((entry) =>
      entry.id === id ? { ...entry, deliverable: false } : entry,
    ))
  }

  function toggleDeliverable() {
    if (active.isReport) updateReportFile(active, { deliverable: !active.deliverable })
    else setFiles((previous) => previous.map((entry) =>
      entry.id === activeId ? { ...entry, deliverable: !entry.deliverable } : entry,
    ))
    menu.current.hidePopover()
  }

  function openDialog(kind) {
    menu.current.hidePopover()
    setFileError('')
    setAction(kind)
    setName(active.name)
    setEditedLink(fileLinkValue(active))
    setLinkError('')
    dialog.current.showModal()
  }

  function applyAction(event) {
    event.preventDefault()
    const nextName = name.trim()
    if (action === 'rename' && !nextName) return

    if (!active) {
      dialog.current.close()
      return
    }

    if (action === 'delete' && active.isReport) {
      try {
        deleteReport(active.reportKey)
      } catch {
        setLinkError('Unable to delete this report.')
        return
      }
    } else if (action === 'delete') {
      setFiles((previous) => previous.filter(({ id }) => id !== activeId))
      removeActivity('file', activeId)
    } else {
      const selectedLink = links.find(({ value }) => value === editedLink)
      if (action === 'link' && editedLink && !selectedLink && editedLink !== fileLinkValue(active)) {
        setLinkError('This link is unavailable. Choose another task or note.')
        return
      }
      let changes = { name: nextName }
      if (action === 'link') {
        changes = editedLink && !selectedLink
          ? { taskId: active.taskId ?? '', notebookId: active.notebookId ?? '' }
          : { taskId: selectedLink?.taskId ?? '', notebookId: selectedLink?.notebookId ?? '' }
      }
      if (active.isReport) {
        if (!updateReportFile(active, changes)) return
      } else {
        setFiles((previous) => previous.map((entry) =>
          entry.id === activeId ? { ...entry, ...changes } : entry,
        ))
      }
    }
    dialog.current.close()
  }

  const linkLabels = new Map(links.map(({ value, label }) => [value, label]))
  function sourceLabels(file) {
    const labels = []
    const manual = linkLabels.get(fileLinkValue(file))
    if (manual) labels.push(manual)
    for (const source of file.sources ?? []) {
      if (source.kind === 'notebook') {
        const note = entries.find(({ id }) => id === source.id)
        if (note?.scope === 'Shared') labels.push(`Notebook · ${note.title}`)
      } else {
        const message = messages.find(({ id }) => id === source.id)
        if (message) labels.push(`Messages · # ${message.channel}`)
      }
    }
    return [...new Set(labels)].join(' / ') || (fileLinkValue(file) ? 'Link unavailable' : '—')
  }

  const actionTitles = { delete: 'Delete file', rename: 'Rename file', link: 'Edit link' }

  return (
    <div className="collab-dashboard files-page">
      <AppHeader showProjectNavigation />
      <main className="fl-main" onScroll={() => {
        if (menu.current.matches(':popover-open')) menu.current.hidePopover()
      }}>
        <div className="fl-content">
          <div className="fl-header">
            <h1>Files</h1>
            <input type="search" aria-label="Search files" placeholder="Search files" value={query}
              onChange={(event) => setQuery(event.target.value)} />
          </div>

          <section className="fl-deliverables" aria-labelledby="fl-deliverables-title">
            <h2 id="fl-deliverables-title">Deliverables</h2>
            {documentStorageKey && (
              <SharedDocuments key={documentStorageKey} storageKey={documentStorageKey} studentId={studentId}
                hasUploads={deliverables.length > 0} dialog={sharedDocumentDialog} />
            )}
            {!project && deliverables.length === 0 && <p>No deliverables yet.</p>}
            {deliverables.length > 0 && (
              <ul>
                {deliverables.map((entry) => (
                  <li key={entry.id} className="fl-deliverable-item">
                    {entry.isReport ? (
                      <Link className="fl-deliverable-link" to={entry.reportUrl}
                        aria-label={`Edit ${entry.name}`}>
                        <FileBadge entry={entry} />{entry.name}
                      </Link>
                    ) : (
                      <button className="fl-deliverable-download" type="button"
                        onClick={() => void downloadFile(entry)} aria-label={`Download ${entry.name}`}>
                        <FileBadge entry={entry} />{entry.name}
                      </button>
                    )}
                    <button className="fl-deliverable-remove" type="button"
                      aria-label={`Remove ${entry.name} from Deliverables`}
                      title="Remove from Deliverables"
                      onClick={() => removeDeliverable(entry.id)}>×</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="fl-table-wrap" role="region" aria-label="Project files" tabIndex={0}>
            <table className="fl-table">
              <thead>
                <tr>
                  <th scope="col">Name</th><th scope="col">Type</th><th scope="col">Uploaded by</th>
                  <th scope="col">Date</th><th scope="col">Linked to</th><th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr key={entry.id}>
                    <th scope="row">
                      {entry.isReport ? (
                        <Link className="fl-file-name fl-report-file" to={entry.reportUrl}>
                          <FileBadge entry={entry} />{entry.name}
                        </Link>
                      ) : (
                        <span className="fl-file-name"><FileBadge entry={entry} />{entry.name}</span>
                      )}
                    </th>
                    <td>{entry.type}</td><td>{entry.isReport && !entry.uploader ? '—' : displayStudentName(entry.uploader, entry.uploaderId)}</td>
                    <td>{entry.addedAt ? <time dateTime={entry.addedAt}>{dateFormat.format(new Date(entry.addedAt))}</time> : '—'}</td>
                    <td>{sourceLabels(entry)}</td>
                    <td><span className="fl-row-actions">
                      {previewSource(entry) && (
                        <button className="fl-more" type="button" aria-label={`Preview ${entry.name}`}
                          onClick={() => openPreview(entry)}>Preview</button>
                      )}
                      <button type="button" className="fl-more" aria-controls="fl-actions"
                      aria-label={`Actions for ${entry.name}`}
                      onClick={(event) => showActions(event, entry.id)}>⋯</button></span></td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr><td colSpan={6}>{library.length ? 'No files match your search.' : 'No files yet.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {fileError && <p role="alert">{fileError}</p>}
          <section className="fl-upload" aria-label="Upload files">
            <label className="fl-drop" data-dragging={dragging}
              onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                const dropped = Array.from(event.dataTransfer.files)
                if (dropped.length) setPending(dropped)
              }}>
              <span aria-hidden="true" className="fl-upload-icon">↑</span>
              <span><strong>Drop files here</strong><small>or click to browse from your computer</small></span>
              <input type="file" multiple aria-label="Choose files" onChange={(event) => {
                const selected = Array.from(event.currentTarget.files)
                if (selected.length) setPending(selected)
                event.currentTarget.value = ''
              }} />
            </label>
            {(project || documentStorageKey) && (
              <div className="fl-upload-actions">
                {project && (
                  <button type="button" className="fl-add-document" onClick={() => {
                    setReportError('')
                    reportDialog.current.showModal()
                  }}><span aria-hidden="true">+</span> New report</button>
                )}
                {documentStorageKey && (
                  <button type="button" className="fl-add-document" onClick={() => sharedDocumentDialog.current.showModal()}>
                    <span aria-hidden="true">+</span> Add shared document
                  </button>
                )}
              </div>
            )}
            {pending.length > 0 && (
              <div className="fl-upload-details">
                <div className="fl-pending">
                  <strong>{pending.length === 1 ? 'Selected file' : 'Selected files'}</strong>
                  <p role="status">{pending.map((file) => file.name).join(', ')}</p>
                </div>
                <FileLinkSelect records={links} value={pendingLink} onChange={setPendingLink} />
                {linkError && <p role="alert">{linkError}</p>}
                <button className="fl-primary" type="button" onClick={upload}>
                  Upload {pending.length > 1 ? 'files' : 'file'}
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <div className="fl-actions" id="fl-actions" popover="auto" ref={menu} aria-label="File actions">
        {active && (
          <>
            <button type="button" onClick={toggleDeliverable}>
              {active.deliverable ? 'Remove from Deliverables' : 'Add to Deliverables'}
            </button>
            <button type="button" onClick={() => { void downloadFile(active); menu.current.hidePopover() }}>Download</button>
            <button type="button" onClick={() => openDialog('link')}>Edit link</button>
            <button type="button" onClick={() => openDialog('rename')}>Rename</button>
            <button type="button" className="fl-danger" onClick={() => openDialog('delete')}>Delete</button>
          </>
        )}
      </div>

      <dialog className="fl-dialog" ref={reportDialog} aria-labelledby="fl-new-report-title"
        onClose={(event) => event.currentTarget.querySelector('form').reset()}>
        <form onSubmit={createReport}>
          <h2 id="fl-new-report-title">New report</h2>
          <label>Report name<input name="title" required maxLength={120} /></label>
          {reportError && <p role="alert">{reportError}</p>}
          <div>
            <button type="button" onClick={() => reportDialog.current.close()}>Cancel</button>
            <button type="submit" className="fl-primary">Create report</button>
          </div>
        </form>
      </dialog>

      <dialog className="fl-dialog fl-preview-dialog" ref={previewDialog} aria-labelledby="fl-preview-title"
        onClose={() => setPreviewId(null)}>
        {previewEntry && (
          <>
            <h2 id="fl-preview-title">{previewEntry.name}</h2>
            {previewEntry.isReport ? (
              <TeamReportPreview storageKey={previewEntry.reportKey} />
            ) : previewFile && <FilePreview entry={previewEntry} preview={previewFile} kind={filePreviewKind(previewFile.file)} />}
            {fileError && <p role="alert">{fileError}</p>}
            <footer>
              <button type="button" onClick={() => void downloadFile(previewEntry)}>
                {previewEntry.isReport ? 'Download Word (.docx)' : 'Download original'}
              </button>
              <button type="button" onClick={() => previewDialog.current.close()}>Close</button>
            </footer>
          </>
        )}
      </dialog>

      <dialog className="fl-dialog" ref={dialog} aria-labelledby="fl-dialog-title">
        <form onSubmit={applyAction}>
          <h2 id="fl-dialog-title">{actionTitles[action]}</h2>
          {action === 'delete' && <p>Delete {active?.name}?</p>}
          {action === 'rename' && (
            <label>File name<input required value={name} onChange={(event) => setName(event.target.value)} /></label>
          )}
          {action === 'link' && (
            <FileLinkSelect records={links} value={editedLink} onChange={setEditedLink} />
          )}
          {linkError && <p role="alert">{linkError}</p>}
          {active?.isReport && fileError && <p role="alert">{fileError}</p>}
          <div>
            <button type="button" onClick={() => dialog.current.close()}>Cancel</button>
            <button type="submit" className={action === 'delete' ? 'fl-danger' : 'fl-primary'}>
              {action === 'delete' ? 'Delete' : 'Save'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
