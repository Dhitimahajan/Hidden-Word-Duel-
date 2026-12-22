import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { Socket } from "socket.io";
import { Sessions } from "../src/auth";
import { DuelGateway } from "../src/gateway";
import type { Store } from "../src/store";

test("an idle socket signs out at the original expiry even after reconnect", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  const sessions = new Sessions();
  const player = { id: "a", username: "alice", totalWins: 0 };
  const { token } = sessions.issue(player);
  const gateway = new DuelGateway(sessions, {} as Store);
  t.mock.timers.tick(86400000 - 5);
  const socket = Object.assign(new EventEmitter(), {
    data: { player },
    handshake: { auth: { token } },
    use: () => {},
    disconnect: () => socket.emit("disconnect"),
  });
  const signedOut = t.mock.fn();
  socket.on("signedOut", signedOut);
  gateway.handleConnection(socket as unknown as Socket);
  t.mock.timers.tick(4);
  assert.equal(signedOut.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(signedOut.mock.callCount(), 1);
  assert.equal(sessions.get(token), undefined);
});
