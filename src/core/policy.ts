/** Every tunable number the orchestrator uses, in one place. */
export const POLICY = {
  supplier: {
    /** Keep searching until this many suppliers are qualified (primary + backup). */
    wanted: 2,
    maxConcurrentCalls: 3,
    maxAttempts: 3,
    retryAfterBusinessHours: 3,
  },
  pcp: {
    /** Consecutive unanswered calls before a human is asked to step in. */
    maxUnansweredCalls: 4,
    retryAfterBusinessHours: 2,
    /** Used when the office gives no date for returning the signed order. */
    defaultPromiseBusinessDays: 2,
    /** Broken promises before we ask the patient to call her doctor too. */
    patientLeverAfterNudges: 2,
    /** After a missed date we expect the paperwork the next business day. */
    promiseAfterNudgeBusinessDays: 1,
    maxNudges: 2,
    maxCorrections: 2,
  },
  patient: {
    maxAttempts: 3,
    retryAfterBusinessHours: 4,
  },
  handoff: {
    maxScheduleAttempts: 2,
    maxConfirmAttempts: 2,
    maxChaseAttempts: 2,
    maxReschedules: 1,
    retryAfterBusinessHours: 2,
    /** Hour of the morning after the promised delivery day when we check. */
    checkHour: 10,
  },
} as const;
