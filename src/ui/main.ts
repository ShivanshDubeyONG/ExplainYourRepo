import { pickBannedWords, type WordSource } from "../game/words";
import { GitHubError, listRepos, loadRepo, parseTarget, REPOS_PER_PAGE, type Repo, type RepoSummary } from "../github";
import "./style.css";

const SOURCE_LABELS: Record<WordSource, string> = {
  buzzword: "buzzword it uses",
  tech: "tech word it uses",
  topic: "one of its topics",
  default: "from our default list",
};

const form = byId<HTMLFormElement>("lookup");
const targetInput = byId<HTMLInputElement>("target");
const findButton = byId<HTMLButtonElement>("find");
const status = byId("status");
const picker = byId("picker");
const filterInput = byId<HTMLInputElement>("filter");
const repoList = byId("repos");
const repoSection = byId("repo");
const backButton = byId<HTMLButtonElement>("back");

let repos: RepoSummary[] = [];

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const target = parseTarget(targetInput.value);
  if (!target) {
    status.textContent = "Enter a GitHub username, like torvalds, or a repo link, like github.com/torvalds/linux.";
    return;
  }
  void whileBusy(async () => {
    picker.hidden = true;
    repoSection.hidden = true;
    if (target.kind === "user") showPicker(target.owner, await listRepos(target.owner));
    else showRepo(await loadRepo(target), false);
  });
});

filterInput.addEventListener("input", showRepoList);

backButton.addEventListener("click", () => {
  repoSection.hidden = true;
  picker.hidden = false;
  filterInput.focus();
});

async function whileBusy(action: () => Promise<void>): Promise<void> {
  status.textContent = "Looking it up on GitHub…";
  findButton.disabled = true;
  repoList.inert = true;
  try {
    await action();
    status.textContent = "";
  } catch (error) {
    status.textContent = error instanceof GitHubError ? error.message : `Something went wrong: ${String(error)}`;
  } finally {
    findButton.disabled = false;
    repoList.inert = false;
  }
}

function showPicker(owner: string, found: RepoSummary[]): void {
  if (found.length === 0) throw new GitHubError(`${owner} has no public repos to pick from.`);
  repos = found;
  byId("picker-title").textContent = `Pick a repo from ${found[0]!.owner}`;
  byId("picker-note").textContent =
    found.length >= REPOS_PER_PAGE
      ? `These are the ${REPOS_PER_PAGE} most recently updated. For any other, paste its link above.`
      : "";
  filterInput.value = "";
  picker.hidden = false;
  showRepoList();
  filterInput.focus();
}

function showRepoList(): void {
  const query = filterInput.value.trim().toLowerCase();
  const matches = repos.filter(({ name, description }) => `${name} ${description}`.toLowerCase().includes(query));
  repoList.replaceChildren(...matches.map(repoItem));
  if (matches.length === 0) repoList.append(textElement("li", "No repos match that."));
}

function repoItem(repo: RepoSummary): HTMLLIElement {
  const button = document.createElement("button");
  button.append(textElement("strong", repo.name), repo.fork ? " (fork)" : "");
  if (repo.description) button.append(textElement("span", repo.description));
  button.addEventListener("click", () => {
    void whileBusy(async () => {
      const loaded = await loadRepo(repo, repo);
      picker.hidden = true;
      showRepo(loaded, true);
    });
  });
  const item = document.createElement("li");
  item.append(button);
  return item;
}

function showRepo(repo: Repo, fromPicker: boolean): void {
  const link = byId<HTMLAnchorElement>("repo-link");
  link.textContent = `${repo.owner}/${repo.name}`;
  link.href = `https://github.com/${repo.owner}/${repo.name}`;
  byId("repo-description").textContent = repo.description;
  byId("words").replaceChildren(
    ...pickBannedWords(repo).map(({ word, source }) => {
      const item = document.createElement("li");
      item.append(textElement("strong", word), ` (${SOURCE_LABELS[source]})`);
      return item;
    }),
  );
  byId("words-note").textContent = repo.readme?.trim() ? "" : "This repo has no README, so some words may be from our default list.";
  backButton.hidden = !fromPicker;
  repoSection.hidden = false;
}

function textElement(tag: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}
