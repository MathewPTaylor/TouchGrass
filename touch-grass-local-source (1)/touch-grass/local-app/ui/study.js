export const presets = [15, 25, 45];
export const studyLimits = { min: 1, max: 300 };

export function initialStudy() {
  return { minutes: 25, subject: '', current: null, sessions: [] };
}

export function parseMinutes(value) {
  if (!/^\d+$/.test(String(value).trim())) return null;
  const minutes = Number(value);
  return minutes >= studyLimits.min && minutes <= studyLimits.max ? minutes : null;
}

export function beginStudy(state, minutes, subject, now, id, category) {
  if (state.current || parseMinutes(minutes) === null) return state;
  const duration = Number(minutes) * 60000;
  const label = subject.trim().slice(0, 60);
  return {
    ...state, minutes: Number(minutes), subject: label,
    current: { id, category, subject: label, duration, startedAt: now, deadline: now + duration, phase: 'running' },
  };
}

export function advanceStudy(state, now) {
  const current = state.current;
  if (current?.phase !== 'running' || current.deadline > now) return state;
  const finishedAt = current.deadline;
  const session = {
    id: current.id, subject: current.subject, duration: current.duration,
    startedAt: current.startedAt, finishedAt, breakStatus: 'offered',
  };
  return {
    ...state,
    current: { ...current, phase: 'break', finishedAt },
    sessions: [session, ...state.sessions],
  };
}

export function remainingStudy(current, now) {
  if (!current) return 0;
  return current.phase === 'running' ? Math.max(0, current.deadline - now) : current.remaining || 0;
}

export function pauseStudy(state, now) {
  const updated = advanceStudy(state, now);
  const current = updated.current;
  if (current?.phase !== 'running') return updated;
  return { ...updated, current: { ...current, phase: 'paused', remaining: remainingStudy(current, now), deadline: null } };
}

export function resumeStudy(state, now) {
  const current = state.current;
  if (current?.phase !== 'paused') return state;
  return { ...state, current: { ...current, phase: 'running', deadline: now + current.remaining, remaining: null } };
}

export function endStudy(state, now) {
  const updated = advanceStudy(state, now);
  if (!updated.current || updated.current.phase === 'break') return updated;
  return { ...updated, current: null };
}

export function completeBreak(state, id, outcome) {
  if (state.current?.id !== id || state.current.phase !== 'break') return state;
  return {
    ...state, current: null,
    sessions: state.sessions.map((session) => session.id === id ? { ...session, breakStatus: outcome } : session),
  };
}

export function changeBreakTarget(state, category) {
  if (state.current?.phase !== 'break') return state;
  return { ...state, current: { ...state.current, category } };
}

export function clockText(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  return minutes + ':' + String(seconds % 60).padStart(2, '0');
}
