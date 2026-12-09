export function currentReadingRelease(release, run, assignment) {
  const snapshot = release?.snapshot;
  if (!snapshot || release.processingWithheld || !run || !assignment) return null;
  if (release.id !== run.id || release.assignmentId !== run.assignmentId || assignment.id !== run.assignmentId ||
      release.studentId !== run.studentId || !Array.isArray(assignment.studentIds) || !assignment.studentIds.includes(run.studentId)) return null;
  if (!Number.isSafeInteger(run.submittedAt) || run.submittedAt <= 0 ||
      !Number.isSafeInteger(run.publishedAt) || run.publishedAt <= 0 || release.publishedAt !== run.publishedAt) return null;
  if (snapshot.id !== run.id || snapshot.studentId !== run.studentId || snapshot.assignmentId !== assignment.id ||
      snapshot.assignment?.id !== assignment.id || snapshot.submittedAt !== run.submittedAt ||
      snapshot.publishedAt !== release.publishedAt || !assignment.lesson?.id || snapshot.lesson?.id !== assignment.lesson.id) return null;
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 || !Number.isSafeInteger(run.revision) ||
      snapshot.revision > run.revision || !snapshot.run?.responses || !Array.isArray(snapshot.report?.rows)) return null;
  return release;
}
