# Explain Your Repo

A browser game. Pick a GitHub repo, then explain it out loud for 45 seconds without saying its 5 banned words. Say three of them and the round ends.

The banned words come from the repo itself: up to 3 buzzwords, then the tech words it leans on.

**In progress.** Repo lookup, banned words and speech recognition work. The playable round, scoring and share cards are still being built.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173/.

- `npm test` runs the automated tests.
- http://localhost:5173/mic-test.html checks how well it hears your voice. Recordings are saved in `recordings/` on your computer and ignored by git.

## Privacy

Speech is recognized in your browser. Your audio is never uploaded, and there are no accounts or analytics. The page contacts GitHub to look up repos and Hugging Face to download the 35 MB speech model once.

## Credits

Speech recognition is [TinyASR](https://github.com/dkaraush/tinyasr). See [NOTICE](NOTICE) for full credits.

Licensed under the [Apache License 2.0](LICENSE).
