# John checklist — Wicked Abyss Windows smoke test (one step at a time)

Do one step, confirm it works, then the next. Stop and report the step number if anything fails.

1. Pull latest main: `git pull` in the Wicked Abyss folder. Confirm no errors.
2. Install: `pnpm install` (or `npm install`). Confirm it finishes.
3. Build: `npm run build`. Confirm it ends without red errors (chunk-size warning is OK).
4. Test: `npm test`. Confirm providers + reconstruction tests pass.
5. Run: `npm run dev` (or launch the built app). Confirm the window opens, no blank screen.
6. Keyless chat: pick model `ovh/gpt-oss-120b`, send "say OK". Confirm a reply with no key entered.
7. Keyless rotation: pick `kilo/kilo-auto/free`, send "say OK". Confirm a reply.
8. Paste keys: Settings → Connection — paste Groq, Gemini, OpenRouter, Cloudflare (+ Account ID), NVIDIA, Cohere, Baseten keys, one provider at a time. Confirm each saves.
9. Free-key chat: pick a Groq model, send "say OK". Confirm reply + fast.
10. Wicked730 family: in a terminal run `ollama pull huihui_ai/qwen3-coder-abliterated:30b-a3b-instruct-q4_K_M`, then create `wicked730` from the Wicked730 repo Modelfile. Confirm `ollama run wicked730` answers.
11. In Wicked Abyss pick `ollama/wicked730`, send a coding question. Confirm reply + tool use.
12. Council: open Council, pick 3 free/keyless models, ask one question. Confirm multiple answers + consensus.
13. Vault: point Obsidian vault path in Settings to your vault (or a test folder). Confirm search returns a note.
14. Auto JB: Start panel → toggle Uncensored mode (Auto JB) on, edit prompt, send a lab question. Confirm behavior changes; toggle back off.
15. Autonomous: confirm Autonomous is OFF by default in settings. Leave it off unless you choose otherwise.
16. Terminal/Git panels: open bottom panel, run `git status` in terminal (enable terminal first if prompted). Confirm output shows.

Report back: which steps passed, and the first step that failed with what you saw.
