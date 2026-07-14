"use strict";

function createCodexBookSessionBinding({ key, cwd, label, session, now = new Date().toISOString() }) {
  return {
    key,
    cwd,
    label,
    sessionId: session.id,
    threadName: session.threadName,
    updatedAt: session.updatedAt,
    ...(session.cwd ? { sessionCwd: session.cwd } : {}),
    boundAt: now,
  };
}

module.exports = {
  createCodexBookSessionBinding,
};
