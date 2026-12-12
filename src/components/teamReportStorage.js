import * as Y from 'yjs'
import { yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap'

export function teamReportKey(project, id) {
  const scope = ['collabeng.teamReport', project.id, project.teamId ?? null]
  return JSON.stringify(id ? [...scope, id] : scope)
}

export function readReport(key) {
  return localStorage.getItem(key)
}

export function reportLibrarySnapshot(project) {
  if (!project) return '[]'
  try {
    const legacyKey = teamReportKey(project)
    const prefix = `${legacyKey.slice(0, -1)},`
    const reports = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key !== legacyKey && (!key?.startsWith(prefix) || !key.endsWith(']'))) continue
      const id = key === legacyKey ? null : JSON.parse(key)[3]
      if (id && !/^[a-f0-9-]{36}$/.test(id)) continue
      reports.push({
        ...reportMetadata(key),
        id: id ? `report:${id}` : 'team-report',
        reportKey: key,
        reportUrl: id ? `/files/team-report/${id}` : '/files/team-report',
        extension: 'DOC',
        type: 'Report',
        isReport: true,
      })
    }
    return JSON.stringify(reports.sort((a, b) => a.id.localeCompare(b.id)))
  } catch {
    return '[]'
  }
}

export function createTeamReport(project, name, uploader, uploaderId) {
  const id = crypto.randomUUID()
  const key = teamReportKey(project, id)
  const doc = new Y.Doc()
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(Y.encodeStateAsUpdate(doc))))
    try {
      updateReportMetadata(key, { name, uploader, uploaderId, addedAt: new Date().toISOString() })
    } catch (error) {
      localStorage.removeItem(key)
      throw error
    }
    return `/files/team-report/${id}`
  } finally {
    doc.destroy()
  }
}

export function mergeReport(doc, snapshot) {
  if (!snapshot) return
  const update = snapshot.startsWith('[')
    ? Uint8Array.from(JSON.parse(snapshot))
    : Uint8Array.from(atob(snapshot), (character) => character.charCodeAt(0))
  Y.applyUpdate(doc, update, 'storage')
}

export function reportMetadataSnapshot(key) {
  try {
    return key ? localStorage.getItem(`${key}:metadata`) ?? '{}' : '{}'
  } catch {
    return '{}'
  }
}

export function reportMetadata(key) {
  try {
    return { name: 'Team report', ...JSON.parse(reportMetadataSnapshot(key)) }
  } catch {
    return { name: 'Team report' }
  }
}

export function updateReportMetadata(key, changes) {
  const metadataKey = `${key}:metadata`
  localStorage.setItem(metadataKey, JSON.stringify({ ...reportMetadata(key), ...changes }))
  window.dispatchEvent(new StorageEvent('storage', { key: metadataKey }))
}

export function deleteReport(key) {
  localStorage.removeItem(key)
  localStorage.removeItem(`${key}:metadata`)
  window.dispatchEvent(new StorageEvent('storage', { key }))
}

export function savedTeamReport(key) {
  const snapshot = readReport(key)
  if (!snapshot) throw new Error('Report unavailable.')
  const doc = new Y.Doc()
  try {
    mergeReport(doc, snapshot)
    const fragment = doc.getXmlFragment('report')
    if (fragment.length || doc.getMap('reportMetadata').has('legacyImported')) {
      return yXmlFragmentToProsemirrorJSON(fragment)
    }
    return {
      type: 'doc',
      content: doc.getText('body').toString().split('\n').map((text) => ({
        type: 'paragraph',
        ...(text ? { content: [{ type: 'text', text }] } : {}),
      })),
    }
  } finally {
    doc.destroy()
  }
}
