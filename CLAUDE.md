# Explain Your Repo

Browser game: explain a GitHub repo out loud for 45 seconds without saying its 5 banned words.

## Tech
- TypeScript static site. No backend, accounts, analytics or AI calls.
- Speech uses TinyASR in the browser. Audio never leaves the device. Never use the browser's built-in speech API.
- Call GitHub without a token, cache results, show a clear message when the hourly limit runs out.
- Treat README text and link values as untrusted: show as plain text, never as HTML.
- Scoring and word picking are plain code.

## Stages
1. Speech test
2. Username or link input, repo picker, 5 banned words
3. Playable round with plain styling, then help the user test it on a real phone to see if phones keep up with the speech engine
4. Three looks for the game screen; the user picks one
5. Score and results screen
6. Share card and dare link
7. Phone layout and final fixes

## Working rules
- Build one stage at a time. After each: test, keep localhost running, give the link and what to try, then stop until the user says "next".
- On feedback, fix only that and show it again.
- Once the user approves a stage, commit and push it to the public GitHub repo `ShivanshDubeyONG/ExplainYourRepo`. Everything pushed is public: no secrets, recordings, personal emails or private paths.
- Don't deploy until the user says "deploy". Ask before opening localhost to the internet.
- Commits use the repo's local git identity (GitHub noreply email).
- Claude must never appear as an author, co-author or contributor in any commit, PR, tag or release. No `Co-Authored-By` or "Generated with" lines. The local hooks `.git/hooks/commit-msg` and `.git/hooks/pre-push` enforce this; never skip them, and check the full history before every push.
- `recordings/` holds the user's voice. It stays on this PC and out of git.
- No unnecessary comments, empty files or extra planning files.
