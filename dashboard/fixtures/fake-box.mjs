// Stands in for the closed box in tests: runs the stand-in for Claude Code directly. `problem` makes the box unavailable.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FAKE = fileURLToPath(new URL('./fake-claude.mjs', import.meta.url));

export function fakeBox({ command = [process.execPath, FAKE] } = {}) {
  const box = {
    problem: null, stuck: false, prepared: 0, stopped: 0,
    async prepare() {
      box.prepared++;
      await new Promise((r) => setTimeout(r, 10));
      if (box.problem) throw Object.assign(new Error(box.problem), { code: box.problem });
    },
    run: ({ folder, command: line }) => spawn(command[0], [...command.slice(1), ...line.slice(1)], { cwd: folder, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }),
    stop: async (child) => { box.stopped++; if (box.stuck) return false; child.kill(); return true; },
    stopNow: (child) => { child?.kill(); },
  };
  return box;
}
