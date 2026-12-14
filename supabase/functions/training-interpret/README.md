# Allenamento · interpretazione con IA
This function is only for the existing active Mister Igea profile. All other accounts are rejected. It uses Supabase user authentication and the caller's own profile access. It does not write to Supabase or store session content.
 
- Keep `verify_jwt=true`; the handler additionally verifies the real signed-in account and active coach profile.
- The function stays off unless **both** `VU_TRAINING_OPENAI_KEY` and `VU_TRAINING_AI_ENABLED=true` are set in the project's Edge Function secrets. Do not reuse the app's public keys or put the provider key in browser code, chat or Git.
- The external request is the exercise text and anonymous marker references, coordinates and number; no database names/IDs/photos/docs. The trainer must not type personal information. No model tools, and `store:false` is set; normal provider data terms still apply.
- Before enabling, use a separate OpenAI API project and a restricted API key; set an appropriate usage budget/alerts and provider project rate limits. The in-memory throttle is best-effort per function instance, not a billing cap. Removal of the flag or key brings back the local-only path.
- Model drafts are checked against the board, then compiled locally with the existing movement engine and ball/clearance rules. An ambiguity prompts for the missing detail rather than saving. Existing board and archive remain available offline.
- `contract.js` must stay byte-for-byte identical to root `mister-board-ai.js` (shared frontend/backend contract).
- Before enabling paid traffic, run `node --test tests/mister-board-ai.test.mjs tests/mister-board-instructions.test.mjs`, then smoke-test with an anonymous synthetic circuit through Mister Igea after configuring the project key.
