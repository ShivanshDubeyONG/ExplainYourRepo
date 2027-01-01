import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { listRepos, loadRepo, parseTarget } from "../src/github";

const user = (owner: string) => ({ kind: "user", owner });
const repo = (owner: string, name: string) => ({ kind: "repo", owner, name });

test.each([
  ["torvalds", user("torvalds")],
  [" @torvalds ", user("torvalds")],
  ["github.com/torvalds/", user("torvalds")],
  ["https://github.com/orgs/vercel/repositories", user("vercel")],
  ["torvalds/linux", repo("torvalds", "linux")],
  ["https://github.com/torvalds/linux", repo("torvalds", "linux")],
  ["http://www.GitHub.com/torvalds/linux/tree/master/fs?x=1#readme", repo("torvalds", "linux")],
  ["git@github.com:torvalds/linux.git", repo("torvalds", "linux")],
  ["vercel/next.js", repo("vercel", "next.js")],
])("understands %s", (input, expected) => {
  expect(parseTarget(input)).toEqual(expected);
});

test.each([
  "",
  "   ",
  "https://gitlab.com/a/b",
  "https://evilgithub.com/a/b",
  "https://github.com.evil.dev/a/b",
  "https://github.com",
  "two words",
  "a/..",
  "a/b/c",
  "-dash",
  "<script>alert(1)</script>",
  "a/b%2f..%2fc",
  "../../user",
  "javascript:alert(1)",
])("rejects %j", (input) => {
  expect(parseTarget(input)).toBeUndefined();
});

const api = { full_name: "ann/tool", description: "A tool", topics: ["x"], language: "Rust", fork: false };
const reply = (body: unknown, status = 200, headers = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  const store: Record<string, string> = {};
  Object.defineProperties(store, {
    getItem: { value: (key: string) => store[key] ?? null },
    setItem: { value: (key: string, value: string) => void (store[key] = value) },
    removeItem: { value: (key: string) => void delete store[key] },
  });
  fetchMock = vi.fn();
  vi.stubGlobal("localStorage", store);
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers({ now: 1_000_000_000_000 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("loads a repo with its README, then answers from the cache", async () => {
  fetchMock.mockImplementation(async (url: string) => (url.endsWith("/readme") ? reply("# Hi") : reply(api)));
  const expected = { owner: "ann", name: "tool", readme: "# Hi", language: "Rust" };
  expect(await loadRepo({ owner: "ann", name: "tool" })).toMatchObject(expected);
  expect(await loadRepo({ owner: "Ann", name: "Tool" })).toMatchObject(expected);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("a repo from the picker needs only its README", async () => {
  fetchMock.mockResolvedValueOnce(reply([api, { full_name: "bad/../name" }, null]));
  const [known, ...rest] = await listRepos("ann");
  expect(rest).toEqual([]);
  fetchMock.mockResolvedValueOnce(reply("", 404));
  expect(await loadRepo(known!, known)).toMatchObject({ name: "tool", readme: null });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("explains the hourly limit and keeps saved repos working", async () => {
  fetchMock.mockResolvedValueOnce(reply([api]));
  await listRepos("ann");
  vi.advanceTimersByTime(2 * 60 * 60 * 1000);
  const headers = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Date.now() / 1000 + 90) };
  fetchMock.mockImplementation(async () => reply({}, 403, headers));
  await expect(listRepos("bob")).rejects.toThrow(/free lookups for this hour. Try again in 2 minutes/);
  expect(await listRepos("ann")).toHaveLength(1);
});

test("a repo that has gone is not served from an old cache", async () => {
  fetchMock.mockResolvedValueOnce(reply([api]));
  await listRepos("ann");
  vi.advanceTimersByTime(2 * 60 * 60 * 1000);
  fetchMock.mockResolvedValueOnce(reply({}, 404));
  await expect(listRepos("ann")).rejects.toThrow(/no user called “ann”/);
});

test.each([
  [async () => reply({}, 404), /no public repo called “ann\/gone”/],
  [async () => reply({}, 500), /GitHub had a problem \(500\)/],
  [async () => Promise.reject(new TypeError("offline")), /Could not reach GitHub/],
])("gives a clear message when a lookup fails", async (answer, message) => {
  fetchMock.mockImplementation(answer);
  await expect(loadRepo({ owner: "ann", name: "gone" })).rejects.toThrow(message);
});

test("works when the browser blocks storage", async () => {
  vi.stubGlobal("localStorage", undefined);
  fetchMock.mockResolvedValueOnce(reply([api]));
  expect(await listRepos("ann")).toHaveLength(1);
});
