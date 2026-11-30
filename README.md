# PracticePilot — Consultancy Operations Copilot

A small, pitch-ready vertical-AI prototype for a consultancy firm. It demonstrates how an AI layer can work with the firm's own operational data instead of acting like a generic chatbot.

## What the prototype does

- Sign up and sign in with Supabase Auth.
- Create client records and consulting projects.
- Track tasks, due dates, priority and status.
- Upload PDF, DOCX and TXT reference documents (up to 10 MB each).
- Extract selectable text from documents in the browser and store the original file in a private Supabase Storage bucket.
- Ask an AI assistant questions using company-level documents and, when selected, that client's documents and project context.
- Generate a first-draft consultancy proposal with `[CONFIRM]` placeholders for unknowns such as pricing and contractual details.
- Paste meeting notes, let the AI propose follow-up tasks, review the suggestions, and approve which tasks are actually saved.

## What it deliberately does not do yet

- It does not send emails, contact clients, modify external systems or autonomously commit work.
- It does not perform OCR on scanned/image-only PDFs.
- It does not use vector embeddings or semantic search yet. The Edge Function passes a limited amount of extracted text from the selected client's documents and general company documents as context. This is suitable for a small controlled demo, not a large document repository.
- Chat history is held in the current browser session only; it is not stored in the database.
- Generated proposals are not automatically saved as official documents.
- It is not a production-ready multi-company SaaS. It is a single-user workspace prototype with row-level access rules.

## Recommended tools

- Node.js 22 or later
- VS Code, or GitHub Codespaces in a browser
- A GitHub account
- A Supabase project on the Free plan
- A Cloudflare account for static hosting
- A Google AI Studio API key for the Gemini Developer API

Check the minimum age and terms for each service before creating accounts. A parent/guardian should assist where a platform requires adult involvement. Do not add a payment card or enable a paid plan for this exercise.

## Part A — Run it on your computer

1. Download and extract this ZIP.
2. Open the `practicepilot-prototype` folder in VS Code (or open it in a GitHub Codespace).
3. Open the integrated terminal.
4. Confirm Node is installed:

   ```bash
   node -v
   npm -v
   ```

   Use Node 22 or later.

5. Install dependencies:

   ```bash
   npm install
   ```

6. Create your environment file:

   **macOS/Linux/GitHub Codespaces**

   ```bash
   cp .env.example .env
   ```

   **Windows PowerShell**

   ```powershell
   Copy-Item .env.example .env
   ```

7. Leave the two values in `.env` until you create the Supabase project in Part B.
8. Start the app:

   ```bash
   npm run dev
   ```

9. Open the local address printed by Vite, normally `http://localhost:5173`.

The screen will explain that Supabase has not been configured yet. That is expected at this stage.

## Part B — Create the Supabase backend

1. Open [Supabase](https://supabase.com/) and create a new project using the Free plan. Keep a note of the project password in a secure place; do not put it in your source code.
2. In the Supabase project, open **Project Settings → API** (the exact menu wording may vary).
3. Copy the project URL and the public/publishable client key (or legacy anon key). Do not copy a `service_role` or secret key into the frontend.
4. Open your local `.env` file and set:

   ```env
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_OR_ANON_KEY
   ```

5. In the Supabase dashboard, open **SQL Editor → New query**.
6. Open `supabase/schema.sql` in VS Code, copy the entire file, paste it into SQL Editor and run it. This creates the four tables, row-level security policies and a private file bucket.
7. In Supabase, open **Authentication → URL Configuration**. During local development, add `http://localhost:5173/**` to the allowed redirect URLs if the dashboard requires it. When deployed, add the Cloudflare Pages URL too.
8. In **Authentication → Providers → Email**, keep email/password sign-in enabled. If email confirmation is enabled, verify the confirmation email before signing in. The platform's default email sender may have low test limits; use the dashboard's supported test process rather than trying to bypass verification.
9. Restart Vite after editing `.env`:

   ```bash
   Ctrl+C
   npm run dev
   ```

10. Refresh the browser. Create an account with the app's sign-up screen, complete email verification if requested, then sign in.

## Part C — Connect the Gemini AI service securely

1. Open [Google AI Studio](https://aistudio.google.com/) and review the current Gemini API terms, model availability and free-tier limits for your account.
2. Generate an API key if your account is eligible. Do not paste it into `.env`, React code, GitHub, screenshots, or the browser.
3. Install/use the Supabase CLI from the project terminal. The following uses `npx` so you do not need a global installation:

   ```bash
   npx supabase login
   ```

4. Link this local folder to the Supabase project. Find the project reference in the Supabase project URL/dashboard:

   ```bash
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```

5. Store the Gemini key as a server-side Supabase Function secret. Set the model to a model currently available to your AI Studio account. The default in this project is `gemini-3.8-flash`; change it if AI Studio shows a different model identifier or if your free tier does not include it.

   ```bash
   npx supabase secrets set GEMINI_API_KEY=PASTE_YOUR_KEY_HERE GEMINI_MODEL=gemini-3.8-flash
   ```

   If your shell treats special characters in the key unusually, quote the value according to your shell's rules.

6. Deploy the AI endpoint:

   ```bash
   npx supabase functions deploy consultancy-copilot
   ```

7. Return to the app, refresh, and open **AI Copilot**. Try a basic question. If it fails, see Troubleshooting below and inspect the function logs in Supabase.

The Gemini free tier may use submitted content to improve Google's products. Do not use it with real client-confidential information, personal data, financial records, employment records or sensitive documents. This demo should use the fictional files in `demo-data/` or other synthetic material only.

## Part D — Add realistic demo information

Use fictional information only. In the app:

1. Open **Clients** and create `Mirembe Foods Ltd` (fictional demo organisation), sector `Food processing`, contact `Grace N.`, and a fictional email such as `grace@example.test`.
2. Open **Projects** and create `Operational Efficiency Assessment`, select Mirembe Foods Ltd, status `Active`, target date `2027-01-15` and a short summary about reviewing procurement, inventory and order fulfilment.
3. Open **Tasks** and add two tasks, for example `Review procurement approval steps` (high priority) and `Prepare stakeholder interview guide` (medium priority).
4. Open **Knowledge**. Upload `demo-data/company-profile-sample.txt` as general company knowledge.
5. Upload `demo-data/client-brief-sample.txt` and associate it with Mirembe Foods Ltd.
6. Open **AI Copilot**, choose Mirembe Foods Ltd in the context selector, and ask:

   - "Summarise the client's main operational challenges."
   - "What information is still missing before we finalise the scope?"
   - "Draft a six-week proposal for this client. Do not invent fees or commitments."

7. Switch to **Meeting actions** and paste the text in `demo-data/meeting-notes-sample.txt`.
8. Generate suggestions. Review each item, uncheck anything you do not want, then approve the selected tasks. Open **Tasks** to show that only the approved actions were added.

The sample organisations and events are fictional. Do not describe them to the investor as real client results.

## Part E — Publish a free demo URL with Cloudflare Pages

1. Create a new empty GitHub repository. Do not add `.env` or any API keys to GitHub.
2. In the project folder, run:

   ```bash
   git init
   git add .
   git commit -m "Build PracticePilot consultancy copilot prototype"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
   git push -u origin main
   ```

3. Open [Cloudflare Pages](https://pages.cloudflare.com/) and connect the GitHub repository.
4. Choose the Vite framework preset, or enter these settings manually:
   - Build command: `npm run build`
   - Build output directory: `dist`
5. In the Pages project's environment variables, add:
   - `VITE_SUPABASE_URL` = your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` = the public/publishable key or anon key
6. Start the first deployment. Cloudflare will provide a `*.pages.dev` URL.
7. Return to Supabase **Authentication → URL Configuration** and add that deployed URL to the allowed redirect URLs; set the Site URL if you are using this as the main demo address.
8. Test sign-up/sign-in, create a client, upload a sample document, and call the AI endpoint from the deployed URL.
9. When you change code, push the changes to GitHub; Cloudflare Pages will rebuild the site.

The Gemini key remains in Supabase Function secrets. The public Supabase client key is designed to be used in the browser; row-level security is what protects each user's records. Never put a Supabase service-role key in a browser app.

## Part F — Demo flow for the person investing

Aim for a 7–10 minute demonstration:

1. **Problem (45 seconds):** Consultancy teams often spread client context, project records, follow-ups and documents across email, spreadsheets and folders. That creates administrative overhead and makes knowledge difficult to reuse.
2. **Show the workspace (60 seconds):** Open the dashboard and point out client, project, task and knowledge counts.
3. **Show the knowledge layer (90 seconds):** Open the fictional Mirembe Foods client and show the uploaded brief. Ask the copilot to summarise the client's challenges and identify missing information.
4. **Show a work product (90 seconds):** Generate a first-draft proposal and show how the assistant uses the consultancy's service approach while leaving fees and unconfirmed details as `[CONFIRM]`.
5. **Show the agent (90 seconds):** Paste the meeting notes, generate follow-up tasks, review the suggestions, and approve them. Then show the tasks on the task board.
6. **Explain the boundary (45 seconds):** The AI recommends and drafts; a staff member approves actions. This is deliberate, not a limitation to hide.
7. **Ask for a pilot (60 seconds):** Request permission to map one real workflow using sanitised or synthetic information and agree on a measurable baseline.

## Suggested pilot metrics

Before proposing savings, measure the current process with the consultancy. Useful metrics include:

- Time to prepare a first proposal draft.
- Time spent finding relevant client documents.
- Minutes between meeting end and recording follow-up actions.
- Percentage of meeting actions captured and assigned.
- Time spent compiling weekly project status reports.
- Number of missed or overdue follow-ups.

Do not claim a percentage improvement until it has been measured in a pilot.

## Troubleshooting

- **The app says Supabase is not configured:** check `.env` names and values, then stop and restart `npm run dev`.
- **Sign-up email does not arrive:** check spam and Supabase Auth email settings/limits. If the platform blocks sending, inspect the dashboard's documented test configuration; do not disable verification to evade controls.
- **AI function returns 401:** sign out and sign in again; make sure you are not invoking the function before authentication.
- **AI function returns 500 about missing secrets:** run the `npx supabase secrets set ...` command again and redeploy the function.
- **AI function returns 429:** the free API quota/rate limit has been reached. Wait for the provider's reset window or use a permitted model with available quota; don't assume the service is unlimited.
- **Model not found / unavailable:** check the model identifier available in Google AI Studio and update `GEMINI_MODEL` in Supabase secrets.
- **PDF upload says no selectable text:** the PDF is likely scanned or image-only. Use a text-based PDF, DOCX or TXT for this prototype. OCR is not included.
- **Cloudflare build fails:** run `npm run build` locally first and inspect the build log; confirm `dist` is the output directory and both `VITE_` variables are present.
- **Supabase free project is paused:** restore it in the Supabase dashboard. Free projects can pause after about a week of low activity; data is retained but the demo may be unavailable until restored.

## Security and honest product positioning

This is a prototype, not a system ready for confidential production workloads. It has basic per-user row-level security, but it has not undergone a security review, penetration test, privacy assessment, backup design, audit logging review or contractual compliance assessment. Use dummy data for the pitch. Do not add a real consultancy's confidential files unless the company has explicitly approved the test and the data handling has been reviewed.
