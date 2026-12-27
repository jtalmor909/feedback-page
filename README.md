# Feedback page

A Claude Code skill. It puts a playing Blings video, screens, designs or copy on a page where people pin comments, mark areas and write notes, then brings the feedback back into your Claude session.

- Say **"feedback page"** for a hosted page with a link you can send to anyone.
- Say **":feedback"** for a local page that only you see, on your Mac.

## Install

You need a Mac, Claude Code, git and Node.js 22 or newer.

```bash
git clone https://github.com/jtalmor909/feedback-page.git ~/.claude/skills/feedback-page
```

Start a new Claude session and say ":feedback".

Already have a `~/.claude/skills/feedback-page` folder from before? Move it out of `~/.claude/skills` first, then run the command above. Your pages, comments and site settings are stored elsewhere and stay.

## Somebody sent you a feedback link?

Open it in your browser. You do not need this skill, Claude or an account. Use the whole link. To pass it on, use "Copy link to share" on the page.

## Updates

The skill updates itself: the first time you use it in a session, Claude pulls the latest version from this repo and tells you if something changed. To update by hand:

```bash
git -C ~/.claude/skills/feedback-page pull --ff-only
```

## Hosted pages: one-time setup

Local pages need no setup. For hosted pages you use your own free Cloudflare account, so your pages and comments are yours.

1. Sign in to Cloudflare:

   ```bash
   npx wrangler login
   ```

2. Create your site, with your own name:

   ```bash
   node ~/.claude/skills/feedback-page/site.mjs setup --owner "Your name"
   ```

The site's settings and private key are saved in `~/.claude/feedback-site/`, outside this repo. Do not share that folder.

## Publish a change (maintainer)

Edit the skill in `~/.claude/skills/feedback-page`, then:

```bash
git -C ~/.claude/skills/feedback-page add -A
```

```bash
git -C ~/.claude/skills/feedback-page commit -m "What changed"
```

```bash
git -C ~/.claude/skills/feedback-page push
```

If files in `site/`, `player.html` or `page.html` changed, also update your own site:

```bash
node ~/.claude/skills/feedback-page/site.mjs deploy
```

The tour is read aloud from the recordings in `voice/`. Each file is named after its text, so a changed or new tour line stays silent until you add a recording: `<first 20 hex of sha256("natural\n" + line)>.m4a`, where the line is the title, a full stop and the text. Add new files to the list in `site/worker.js` too.

Everyone gets it the next time they use the skill in a new session.

The Instrument Sans font is included under the SIL Open Font License, see `fonts/OFL.txt`.
