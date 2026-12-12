import { createContext, useContext } from 'react'

export const defaultProject = {
  id: 'robot',
  name: 'Autonomous Delivery Robot',
  courseCode: 'MIE346',
  term: 'Fall 2026',
  teamMembers: [{ id: 'demo-teammate', name: 'Jamie Chen (example)' }],
  evaluationRounds: [{ id: 'demo-check-in', label: 'Team check-in', active: true }],
}

export const WorkspaceContext = createContext(null)
export function sharedDocumentsKey(project, studentId) {
  return JSON.stringify(['collabeng.sharedDocuments', project.id, project.teamId ?? null, studentId])
}

export function readSharedDocuments(key) {
  try {
    const documents = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(documents) ? documents.filter(({ url }) => typeof url === 'string' && url.length > 0) : []
  } catch {
    return []
  }
}

const tasksStorageKey = 'collabeng.projectTasks'

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) throw new Error('WorkspaceProvider is missing.')
  // Keep raw files available to the owner's Personal notebook.
  // Only explicitly shared sources appear in the shared library.
  const sharedNoteIds = new Set(workspace.entries
    .filter((entry) => entry.scope === 'Shared').map(({ id }) => id))
  const sharedFiles = workspace.files.filter((file) => file.libraryUpload === true
    || (file.sources ?? []).some((source) => source.kind === 'message'
      || (source.kind === 'notebook' && sharedNoteIds.has(source.id))))
  return { ...workspace, sharedFiles }
}

function readTasks() {
  try {
    const records = JSON.parse(sessionStorage.getItem(tasksStorageKey) ?? '[]')
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

const dueDatePattern = /^\d{4}-\d{2}-\d{2}$/

// Replace this data source with the project-scoped dashboard response when the API is available.
export function useDashboardData() {
  const { sharedFiles, entries, activities, studentId, project } = useWorkspace()
  const myOpenTasks = studentId
    ? readTasks().filter((task) => task?.assigneeId === studentId
      && typeof task.title === 'string' && task.status !== 'Done')
    : []

  const upcomingTasks = myOpenTasks
    .filter((task) => typeof task.due === 'string' && dueDatePattern.test(task.due)
      && !Number.isNaN(Date.parse(task.due)))
    .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title))

  const sharedEntries = entries.filter((entry) => entry.scope === 'Shared')
  const sharedIds = new Set(sharedEntries.map(({ id }) => id))
  const filesById = new Map(sharedFiles.map((file) => [file.id, file]))

  const documentActivity = project ? readSharedDocuments(sharedDocumentsKey(project, studentId)).map((document) => ({
    id: `shared-document-added:${document.id}`,
    kind: 'shared-document-added',
    actorName: document.addedBy,
    title: document.name,
    occurredAt: document.addedAt,
  })) : []
  const recentActivity = [...activities, ...documentActivity].flatMap((activity) => {
    if (activity.kind.startsWith('note-') && !sharedIds.has(activity.targetId)) return []
    if (activity.kind === 'file-uploaded') {
      const file = filesById.get(activity.targetId)
      return file ? [{ ...activity, title: file.name }] : []
    }
    return [activity]
  }).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))

  return {
    openTaskCount: myOpenTasks.length,
    sharedNotesCount: sharedEntries.length,
    fileCount: sharedFiles.length,
    upcomingTasks,
    recentActivity,
  }
}
