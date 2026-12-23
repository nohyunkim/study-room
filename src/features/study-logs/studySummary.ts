/** The number may exceed 100%, while the progress bar stops at 100%. */
export function goalProgress(studiedMin: number, goalMin: number) {
  const percent = goalMin > 0 ? Math.round((studiedMin / goalMin) * 100) : 0
  return {
    percent,
    barPercent: Math.min(percent, 100),
    remainingMin: Math.max(goalMin - studiedMin, 0),
  }
}
