import { useState } from 'react'
import AppHeader from '../components/AppHeader'
import { useWorkspace } from '../components/WorkspaceData'

const criteria = [
  {
    id: 'contribution',
    title: 'Contribution to the team’s work',
    anchors: [
      'Left agreed work unfinished.',
      'Finished agreed tasks on time.',
      'Finished tasks and pitched in when needed.',
    ],
  },
  {
    id: 'interaction',
    title: 'Interaction with teammates',
    anchors: [
      'Dismissed teammates’ input.',
      'Responded respectfully to input.',
      'Drew quieter teammates into discussions.',
    ],
  },
  {
    id: 'coordination',
    title: 'Keeping the team on track',
    anchors: [
      'Missed delays affecting the plan.',
      'Checked progress against deadlines.',
      'Flagged risks early and helped replan.',
    ],
  },
  {
    id: 'quality',
    title: 'Commitment to quality',
    anchors: [
      'Skipped agreed quality checks.',
      'Checked work before handoff.',
      'Helped fix quality issues before submission.',
    ],
  },
  {
    id: 'skills',
    title: 'Relevant knowledge and skills',
    anchors: [
      'Needed repeated help with assigned tasks.',
      'Applied relevant skills to assigned tasks.',
      'Used relevant skills to solve a team problem.',
    ],
  },
]
const emptyReview = { ratings: {}, example: '', nextStep: '' }

export default function PeerEvaluation() {
  const { project, studentId } = useWorkspace()
  const round = project?.evaluationRounds?.find(({ active }) => active)
  const reviewKey = JSON.stringify([project?.id, project?.teamId, round?.id])
  const participants = [
    { id: 'self', name: 'Self-reflection' },
    ...(project?.teamMembers ?? []).filter(({ id }) => id !== studentId),
  ]
  const [selected, setSelected] = useState('self')
  const [reviews, setReviews] = useState({})
  const [announcement, setAnnouncement] = useState('')
  const roundReviews = reviews[reviewKey] ?? {}
  const participant = participants.find(({ id }) => id === selected) ?? participants[0]
  const isSelf = participant.id === 'self'
  const completed = participants.filter(({ id }) => roundReviews[id]).length

  function saveReview(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const nextReviews = {
      ...roundReviews,
      [participant.id]: {
        ratings: Object.fromEntries(criteria.map(({ id }) => [id, form.get(id)])),
        example: form.get('example'),
        nextStep: form.get('nextStep'),
      },
    }
    setReviews({ ...reviews, [reviewKey]: nextReviews })
    const next = participants.find(({ id }) => !nextReviews[id])
    const complete = !next && project.teamMembers != null
    setAnnouncement(complete ? 'All responses for this round are complete.' : 'Response recorded on this page.')
    if (next) setSelected(next.id)
    event.currentTarget.closest('main').scrollTo({ top: 0 })
  }

  const currentReview = roundReviews[participant.id] ?? emptyReview

  return (
    <div className="collab-dashboard">
      <AppHeader showProjectNavigation />
      <div className="cd-body">
        <main className="sc-main pe-page">
          <div className="pe-content">
            {!round ? (
              <p>No evaluation is open for this project.</p>
            ) : (
              <>
                {project.teamMembers == null && <p role="status">The project team roster is unavailable.</p>}
                <div className="pe-controls">
                  <div className="pe-people" role="group" aria-label="People to evaluate">
                    {participants.map(({ id, name }) => (
                      <button key={id} type="button" aria-pressed={participant.id === id} onClick={() => {
                        setSelected(id)
                        setAnnouncement('')
                      }}>
                        <span>{name}</span>
                        {roundReviews[id] && <span className="pe-done" aria-label="Complete">✓</span>}
                      </button>
                    ))}
                  </div>
                  <div className="pe-progress">
                    <label htmlFor="pe-progress">{completed} of {participants.length} responses complete</label>
                    <progress id="pe-progress" value={completed} max={participants.length} />
                  </div>
                </div>
                <form key={JSON.stringify([reviewKey, participant.id])} className="pe-form" onSubmit={saveReview}>
                  <h2>{participant.name}</h2>
                  <p>Choose one rating per row. 1 is low and 5 is high.</p>
                  <div className="pe-table-wrap" role="region" aria-label="Teamwork ratings" tabIndex={0}>
                    <table className="pe-table">
                      <thead>
                        <tr>
                          <th scope="col">Teamwork dimension</th>
                          {[1, 2, 3, 4, 5].map((score) => <th key={score} scope="col">{score}</th>)}
                          <th scope="col">Not observed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {criteria.map(({ id, title }) => (
                          <tr key={id}>
                            <th scope="row">{title}</th>
                            {['1', '2', '3', '4', '5', 'na'].map((value) => (
                              <td key={value}>
                                <label className="pe-rating">
                                  <input
                                    type="radio"
                                    name={id}
                                    value={value}
                                    aria-label={`${title}: ${value === 'na' ? 'Not observed' : value}`}
                                    defaultChecked={currentReview.ratings[id] === value}
                                    required
                                  />
                                </label>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <details className="pe-guide">
                    <summary>Rating guide</summary>
                    <dl>
                      {criteria.map(({ id, title, anchors }) => (
                        <div key={id}>
                          <dt>{title}</dt>
                          <dd>{anchors.map((anchor, index) => (
                            <span key={anchor}><strong>{index * 2 + 1}</strong> {anchor}</span>
                          ))}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                  <div className="pe-responses">
                    <label className="pe-field">
                      {isSelf ? 'What did you contribute during this phase?' : 'What is one specific way this teammate helped?'}
                      <textarea name="example" rows={2} defaultValue={currentReview.example} />
                    </label>
                    <label className="pe-field">
                      {isSelf ? 'What will you do differently next phase?' : 'What is one thing this teammate could do differently in the next phase to help the team?'}
                      <textarea name="nextStep" rows={2} defaultValue={currentReview.nextStep} />
                    </label>
                  </div>
                  <button className="pe-save" type="submit">Save response</button>
                </form>
                <p className="pe-status" role="status">{announcement}</p>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
