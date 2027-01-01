import type { RepoText } from "./game/words";

const API = "https://api.github.com";
const CACHE_PREFIX = "github:";
const FRESH_MS = 60 * 60 * 1000;
const README_LIMIT = 50_000;
const DESCRIPTION_LIMIT = 500;
export const REPOS_PER_PAGE = 100;

const OWNER = /^[a-z\d][a-z\d_-]{0,38}$/i;
const REPO = /^(?!\.{1,2}$)[\w.-]{1,100}$/;

export type Target = { kind: "user"; owner: string } | { kind: "repo"; owner: string; name: string };

export interface RepoSummary extends Omit<RepoText, "readme"> {
  owner: string;
  fork: boolean;
}

export interface Repo extends RepoSummary {
  readme: string | null;
}

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly temporary = false,
  ) {
    super(message);
  }
}

export function parseTarget(input: string): Target | undefined {
  const text = input.trim();
  const link = /^(?:https?:\/\/)?(?:www\.)?github\.com(?:\/|$)(.*)$/i.exec(text) ?? /^git@github\.com:(.*)$/i.exec(text);
  const path = (link ? link[1]! : text.replace(/^@/, "")).split(/[?#]/)[0]!;
  const parts = path.split("/").filter(Boolean);
  if (link && parts[0]?.toLowerCase() === "orgs") parts.splice(0, parts.length, ...parts.slice(1, 2));
  const [owner, repo] = parts;
  if (!owner || !OWNER.test(owner) || (!link && parts.length > 2)) return undefined;
  if (!repo) return { kind: "user", owner };
  const name = repo.replace(/\.git$/i, "");
  return REPO.test(name) ? { kind: "repo", owner, name } : undefined;
}

export function listRepos(owner: string): Promise<RepoSummary[]> {
  return cached(`repos/${owner}`, async () => {
    const response = await request(`/users/${owner}/repos?type=owner&sort=pushed&per_page=${REPOS_PER_PAGE}`);
    if (response.status === 404) throw new GitHubError(`GitHub has no user called “${owner}”. Check the spelling.`);
    const body: unknown = await readJson(response);
    return (Array.isArray(body) ? body : []).flatMap((item) => toSummary(item) ?? []);
  });
}

export function loadRepo(target: { owner: string; name: string }, known?: RepoSummary): Promise<Repo> {
  const path = `${target.owner}/${target.name}`;
  return cached(`repo/${path}`, async () => {
    const [summary, readme] = await Promise.all([known ?? loadSummary(path), loadReadme(path)]);
    return { ...summary, readme };
  });
}

async function loadSummary(path: string): Promise<RepoSummary> {
  const response = await request(`/repos/${path}`);
  if (response.status === 404) {
    throw new GitHubError(`GitHub has no public repo called “${path}”. It may be private or misspelled.`);
  }
  const summary = toSummary(await readJson(response));
  if (!summary) throw new GitHubError("GitHub sent back something unexpected. Please try again.");
  return summary;
}

async function loadReadme(path: string): Promise<string | null> {
  const response = await request(`/repos/${path}/readme`, "application/vnd.github.raw+json");
  if (response.status === 404) return null;
  if (!response.ok) throw unexpected(response);
  return (await response.text()).slice(0, README_LIMIT);
}

async function request(path: string, accept = "application/vnd.github+json"): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(API + path, {
      headers: { Accept: accept },
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw new GitHubError("Could not reach GitHub. Check your connection, then try again.", true);
  }
  if (response.status === 429 || (response.status === 403 && isLimited(response.headers))) {
    throw new GitHubError(limitMessage(response.headers), true);
  }
  return response;
}

function isLimited(headers: Headers): boolean {
  return headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after");
}

function limitMessage(headers: Headers): string {
  const retryAfter = Number(headers.get("retry-after"));
  const reset = retryAfter ? Date.now() + retryAfter * 1000 : Number(headers.get("x-ratelimit-reset")) * 1000;
  const minutes = Math.max(1, Math.ceil((reset - Date.now()) / 60_000));
  const wait = reset ? `in ${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "in an hour";
  return `You've used up GitHub's free lookups for this hour. Try again ${wait}. Repos you already opened still work.`;
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw unexpected(response);
  return response.json();
}

function unexpected(response: Response): GitHubError {
  return new GitHubError(`GitHub had a problem (${response.status}). Please try again in a minute.`, true);
}

function toSummary(value: unknown): RepoSummary | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const data = value as Record<string, unknown>;
  const [owner = "", name = ""] = asText(data.full_name).split("/");
  if (!OWNER.test(owner) || !REPO.test(name)) return undefined;
  return {
    owner,
    name,
    description: asText(data.description).slice(0, DESCRIPTION_LIMIT),
    topics: Array.isArray(data.topics) ? data.topics.filter((topic) => typeof topic === "string") : [],
    language: asText(data.language),
    fork: data.fork === true,
  };
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

async function cached<T>(name: string, load: () => Promise<T>): Promise<T> {
  const key = CACHE_PREFIX + name.toLowerCase();
  const saved = readCache<T>(key);
  if (saved && Date.now() - saved.savedAt < FRESH_MS) return saved.value;
  try {
    const value = await load();
    writeCache(key, JSON.stringify({ savedAt: Date.now(), value }));
    return value;
  } catch (error) {
    if (saved && error instanceof GitHubError && error.temporary) return saved.value;
    throw error;
  }
}

function readCache<T>(key: string): { savedAt: number; value: T } | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, text: string): void {
  try {
    localStorage.setItem(key, text);
  } catch {
    try {
      for (const old of Object.keys(localStorage).filter((name) => name.startsWith(CACHE_PREFIX))) {
        localStorage.removeItem(old);
      }
      localStorage.setItem(key, text);
    } catch {
      return;
    }
  }
}
