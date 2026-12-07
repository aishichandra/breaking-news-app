// Who gave a grade. A model grade is stored in `verdict` too (so totals include
// it); it stays the model's until a person grades the answer, which moves
// graded_at away from the time the model's grade was applied.
const time = (value) => (value ? new Date(value).getTime() : NaN)

export const aiApplied = (answer) =>
  Boolean(answer?.verdict) && time(answer.graded_at) === time(answer.judge?.applied_at)

export const humanVerdict = (answer) => (aiApplied(answer) ? null : (answer?.verdict ?? null))

export const aiVerdict = (answer) => (answer?.judge?.status === 'error' ? null : (answer?.judge?.verdict ?? null))
