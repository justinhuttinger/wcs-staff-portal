// What "caught up" means, defined once.
//
// Kept out of the sync service and out of the route because three separate
// places need the same answer -- the sync stamps it on the row, the report
// rolls it up, and the tests check it -- and a second copy would be a second
// definition to drift.
//
// FOUR STATES, AND THE FOURTH IS THE POINT
//
//   complete     finished, whenever
//   overdue      past its due date and not finished
//   in_progress  started, not finished, still has time
//   not_started  assigned, untouched, still has time
//
// Overdue wins over progress: a course 71% done and a week late is late. The
// percentage is kept on the row so the report can still say "they were most of
// the way there", which is a different conversation with that person than
// "they never opened it".
//
// AN ASSIGNMENT WITH NO DUE DATE CAN NEVER BE OVERDUE. Operandio allows it --
// the one observation assignment in the data has dueAt null -- and the honest
// reading is that nobody has been told when to finish, so it sits in
// in_progress or not_started indefinitely rather than being counted against
// anyone. The report shows those separately.

const STATUSES = ['complete', 'overdue', 'in_progress', 'not_started']

/**
 * @param row   { dueAt, status: { completedAt, percentComplete } } as the API returns it
 * @param now   ms epoch, injected so the tests are not clock-dependent
 */
function assignmentStatus(row, now = Date.now()) {
  const st = (row && row.status) || {}

  // Observation courses: a sign-off is finished when the trainer either
  // trained it or SKIPPED it (Justin, 2026-11-30: skipping means "they already
  // know this"). Complete once every module is one or the other. Skips are
  // still counted separately so the report can show them.
  if (row && row.course && row.course.type === 'observation') {
    const m = moduleCounts(row)
    if (m.total > 0 && m.done + m.skipped >= m.total) return 'complete'
    const due = row.dueAt ? Date.parse(row.dueAt) : null
    if (Number.isFinite(due) && due < now) return 'overdue'
    return m.done > 0 || m.skipped > 0 ? 'in_progress' : 'not_started'
  }

  if (st.completedAt) return 'complete'

  const due = row && row.dueAt ? Date.parse(row.dueAt) : null
  const hasDue = Number.isFinite(due)
  if (hasDue && due < now) return 'overdue'

  return Number(st.percentComplete) > 0 ? 'in_progress' : 'not_started'
}

/**
 * Is this person caught up right now?
 *
 * Nothing overdue. Someone with three untouched courses that are not due yet is
 * caught up -- they have not missed anything. Someone with one overdue course
 * is not, however much else they have finished.
 */
function isCaughtUp(assignments) {
  return (assignments || []).every(a => a.status !== 'overdue')
}

/**
 * Roll a set of assignment rows into the counts every view needs.
 *
 * `people` is passed separately rather than derived from the assignments,
 * because the number that matters most -- staff with nothing assigned at all --
 * cannot be derived from a list of assignments by definition.
 */
function rollUp(assignments, people = []) {
  const counts = { complete: 0, overdue: 0, in_progress: 0, not_started: 0 }
  const byPerson = new Map()
  for (const a of assignments || []) {
    if (counts[a.status] === undefined) counts[a.status] = 0
    counts[a.status] += 1
    if (!byPerson.has(a.user_id)) byPerson.set(a.user_id, [])
    byPerson.get(a.user_id).push(a)
  }

  const total = (assignments || []).length
  const decided = total - counts.not_started - counts.in_progress
  const peopleIds = (people || []).map(p => p.user_id)
  const unassigned = peopleIds.filter(id => !byPerson.has(id))
  const behind = peopleIds.filter(id => (byPerson.get(id) || []).some(a => a.status === 'overdue'))

  return {
    assignments: total,
    ...counts,
    // Of the work that has come due, how much was done. Assignments not yet due
    // are excluded from both halves -- counting them as failures would make the
    // number fall every time somebody assigns a course.
    percent_complete: decided > 0 ? Math.round((counts.complete / decided) * 1000) / 10 : null,
    people: peopleIds.length,
    people_with_assignments: peopleIds.length - unassigned.length,
    people_unassigned: unassigned.length,
    people_behind: behind.length,
    people_caught_up: peopleIds.length - unassigned.length - behind.length,
  }
}

/**
 * Module breakdown for an assignment as the API returns it.
 *
 * `status.modules` only lists modules the person has reached, so the total
 * comes from the course. done = completed and not skipped.
 */
function moduleCounts(row) {
  const mods = (row && row.status && row.status.modules) || []
  const total = Number(row && row.course && row.course.numberOfModules) || mods.length
  let done = 0
  let skipped = 0
  for (const m of mods) {
    if (m.skipped) skipped += 1
    else if (m.completedAt) done += 1
  }
  return {
    total,
    done,
    skipped,
    list: mods.map(m => ({
      id: m.module?.id || null,
      name: m.module?.name || null,
      completed_at: m.completedAt || null,
      skipped: !!m.skipped,
    })),
  }
}

// ---------------------------------------------------------------------------
// New hire pipeline: the online course, then trainer sign-offs.
//
// Course ids, not names: names get edited, ids do not. Both courses were
// created 2026-11-30.
// ---------------------------------------------------------------------------

const NEW_HIRE_COURSES = {
  online: process.env.TRAINING_NEW_HIRE_ONLINE_COURSE_ID || '6b0dcc33a56b28a2a98dc0ea',           // WCS New Hire Onboarding
  observation: process.env.TRAINING_NEW_HIRE_OBSERVATION_COURSE_ID || '6a341dcc9954454cbdb4dc94', // New Hire Observation
}

// In pipeline order.
const NEW_HIRE_STAGES = [
  'online_not_started',
  'online_in_progress',
  'waiting_observation',
  'observation_in_progress',
  'complete',
]

/** Latest assignment (by assigned_at, then id) of a course, or null. */
function latest(rows, courseId) {
  const mine = (rows || []).filter(a => a.course_id === courseId)
  if (mine.length === 0) return null
  return mine.sort((a, b) =>
    String(b.assigned_at || '').localeCompare(String(a.assigned_at || ''))
    || String(b.id).localeCompare(String(a.id)))[0]
}

/**
 * Where one person is in the new hire pipeline, from their stored assignment
 * rows (operandio_training_assignments shape). Null when they have neither
 * course, so they stay out of the report entirely.
 *
 * The online course gates the stage: someone observed before finishing the
 * videos is still "online in progress", and the sign-off count shows the rest.
 * Waiting on observation = online done and no sign-off finished yet, whether or
 * not the observation course has been assigned (`observation_assigned` says).
 */
function newHireStage(rows, courses = NEW_HIRE_COURSES) {
  const online = latest(rows, courses.online)
  const obs = latest(rows, courses.observation)
  if (!online && !obs) return null

  const onlineDone = online?.status === 'complete'
  // Trained or skipped: both finish a sign-off.
  const signoffsDone = (obs?.modules_done || 0) + (obs?.modules_skipped || 0)
  let stage
  if (!onlineDone) {
    const started = online && ((online.modules_done || 0) > 0 || Number(online.percent_complete) > 0)
    stage = started ? 'online_in_progress' : 'online_not_started'
  } else if (obs?.status === 'complete') {
    stage = 'complete'
  } else if (signoffsDone > 0) {
    stage = 'observation_in_progress'
  } else {
    stage = 'waiting_observation'
  }

  return {
    stage,
    overdue: online?.status === 'overdue' || obs?.status === 'overdue',
    online,
    observation: obs,
    online_assigned: !!online,
    observation_assigned: !!obs,
  }
}

/** Counts and percentages over a set of newHireStage results. */
function rollUpNewHire(entries) {
  const counts = Object.fromEntries(NEW_HIRE_STAGES.map(s => [s, 0]))
  let overdue = 0
  let onlineDone = 0
  for (const e of entries) {
    counts[e.stage] += 1
    if (e.overdue) overdue += 1
    if (e.online?.status === 'complete') onlineDone += 1
  }
  const n = entries.length
  const pct = x => (n > 0 ? Math.round((x / n) * 1000) / 10 : null)
  return {
    people: n,
    ...counts,
    overdue,
    online_complete: onlineDone,
    percent_online_complete: pct(onlineDone),
    percent_fully_trained: pct(counts.complete),
  }
}

module.exports = {
  STATUSES, assignmentStatus, isCaughtUp, rollUp, moduleCounts,
  NEW_HIRE_COURSES, NEW_HIRE_STAGES, newHireStage, rollUpNewHire,
}
