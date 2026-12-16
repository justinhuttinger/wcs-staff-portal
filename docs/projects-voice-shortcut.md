# Projects by voice (iPhone Shortcut)

Say something like *"Hey Siri, portal task"*, then *"have Mike fix the front
desk printer by Friday and remind me to order new bands"*. The Shortcut sends
the text to the portal, Claude (Haiku 5.5) turns it into tasks, and they are
created in Projects exactly as if you had made them in the portal: same
history, same Google Chat DMs to assignees. Nothing goes through the Claude
app, so no chats pile up there.

Cost: well under $0.001 per request on the portal's existing Anthropic key.
Dictation happens on the iPhone and is free.

## 1. Server setup (once)

1. Make a long random key for each person who will use it (at least 24
   characters; 40+ is better). A password manager's generator works, or:

   ```bash
   openssl rand -base64 36
   ```

2. In the auth API's environment (Render), add:

   ```
   PROJECTS_VOICE_KEYS=justin@wcstrength.com=<the key>
   ```

   More people: separate pairs with commas,
   `a@wcstrength.com=<key1>,b@wcstrength.com=<key2>`. Each email must be an
   active portal account that is a Projects member (Admin > Projects).
   `ANTHROPIC_API_KEY` is already set for Day One.

3. Redeploy. To revoke a key, remove its pair and redeploy.

## 2. The Shortcut (on the iPhone)

In the Shortcuts app, tap **+** and add these actions in order:

1. **Dictate Text** — Language: English; Stop Listening: *After Pause*.
2. **Get Contents of URL**
   - URL: `https://api.wcstrength.com/projects-voice`
   - Method: **POST**
   - Headers: `Authorization` = `Bearer <your key>`
   - Request Body: **JSON**, one field: `text` (Text) = *Dictated Text*
3. **Get Dictionary Value** — Get *Value* for key `message` in *Contents of URL*.
4. **Speak Text** (or **Show Result**) — *Dictionary Value*.

Name the Shortcut something easy to say, like **Portal task**, so
"Hey Siri, portal task" runs it. You can also add it to the Action button,
Lock Screen or Back Tap.

## What it understands

- Several tasks in one go ("…and also…").
- People by name, matched to Projects members; "me" means you.
- Days and dates ("Friday", "next Tuesday", "December 30") become due dates.
- "urgent", "ASAP", "important" raise the priority; otherwise medium.
- A category when one clearly fits.

Up to 10 tasks per request and 10 requests a minute.

## Replies

The Shortcut always gets a `message` to speak, for example:

- `Added 2 tasks: Fix front desk printer (Mike); Order new bands.`
- `That key is not valid. Check the key in your Shortcut.`
- `You don't have Projects yet. Ask an admin to add you in Admin > Projects.`

Code: `auth/src/routes/projectsVoice.js`, `auth/src/services/projects/voice.js`.
