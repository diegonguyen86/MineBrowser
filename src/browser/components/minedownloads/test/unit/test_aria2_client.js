/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Protocol tests for Aria2Client with an in-memory fetch (deterministic; a
// real httpd.js server resets connections intermittently on Windows).

const { Aria2Client, Aria2Error } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/Aria2Client.sys.mjs"
);

const SECRET = "s3cr3t";
const PORT = 6800;
let received = [];

function answer(call) {
  if (
    call.params?.[0] !== `token:${SECRET}` &&
    call.method !== "system.multicall"
  ) {
    return { error: { code: 1, message: "Unauthorized" } };
  }
  switch (call.method) {
    case "aria2.getVersion":
      return { result: { version: "1.37.0" } };
    case "aria2.addUri":
      return { result: call.params[2].gid };
    case "aria2.tellStatus":
      if (call.params[1] === "bad") {
        return { error: { code: 1, message: "GID bad is not found" } };
      }
      return { result: { gid: call.params[1], status: "active" } };
    case "system.multicall":
      return {
        result: call.params[0].map(c => {
          const r = answer({ method: c.methodName, params: c.params });
          return r.error ? r.error : [r.result];
        }),
      };
  }
  return { error: { code: 1, message: "unknown method" } };
}

async function fakeFetch(url, options) {
  Assert.equal(
    url,
    `http://127.0.0.1:${PORT}/jsonrpc`,
    "talks to loopback only"
  );
  Assert.equal(options.method, "POST");
  Assert.ok(options.signal, "request is abortable");
  const call = JSON.parse(options.body);
  received.push(call);
  const body = { jsonrpc: "2.0", id: call.id, ...answer(call) };
  return { status: 200, json: async () => body };
}

function client(secret = SECRET, fetchImpl = fakeFetch, timeoutMs = 5000) {
  return new Aria2Client({ port: PORT, secret, fetchImpl, timeoutMs });
}

add_task(async function test_token_is_sent() {
  received = [];
  const version = await client().getVersion();
  Assert.equal(version.version, "1.37.0");
  Assert.equal(received[0].params[0], `token:${SECRET}`);
  Assert.equal(received[0].jsonrpc, "2.0");
});

add_task(async function test_addUri_options() {
  received = [];
  const gid = await client().addUri(["https://example.com/a.zip"], {
    gid: "0123456789abcdef",
    dir: "C:\\d",
  });
  Assert.equal(gid, "0123456789abcdef");
  Assert.deepEqual(received[0].params[1], ["https://example.com/a.zip"]);
  Assert.equal(received[0].params[2].dir, "C:\\d");
});

add_task(async function test_error_is_thrown() {
  await Assert.rejects(
    client("wrong").getVersion(),
    e => e instanceof Aria2Error && e.code === 1
  );
});

add_task(async function test_multicall_mixed_results() {
  received = [];
  const results = await client().multicall([
    ["aria2.tellStatus", "aaaa", ["status"]],
    ["aria2.tellStatus", "bad", ["status"]],
  ]);
  Assert.equal(results[0].status, "active");
  Assert.ok(
    results[1] instanceof Aria2Error,
    "failed call becomes an Aria2Error"
  );
  Assert.equal(received[0].method, "system.multicall");
  Assert.equal(
    received[0].params[0][0].params[0],
    `token:${SECRET}`,
    "token added to each inner call"
  );
});

add_task(async function test_invalid_json() {
  const broken = async () => ({
    status: 500,
    json: async () => JSON.parse("<html>"),
  });
  await Assert.rejects(
    client(SECRET, broken).getVersion(),
    e => e instanceof Aria2Error && e.code === -1
  );
});

add_task(async function test_network_error_propagates() {
  const dead = async () => {
    throw new TypeError("NetworkError when attempting to fetch resource.");
  };
  await Assert.rejects(client(SECRET, dead).getVersion(), /NetworkError/);
});

add_task(async function test_timeout_aborts_request() {
  // Never answers; only resolves when the client aborts.
  const hanging = (url, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError"))
      );
    });
  const start = Date.now();
  await Assert.rejects(
    client(SECRET, hanging, 200).getVersion(),
    e => e.name === "AbortError"
  );
  Assert.less(Date.now() - start, 3000, "aborted by the client timeout");
});
