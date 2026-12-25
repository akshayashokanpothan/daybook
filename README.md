# Daybook

A light learning platform for one-on-one mentorship. Paste a Google Drive folder link and the sessions appear day by day, with slides, notes and recordings in a built-in viewer.

Drive is the only storage. There is no database, no framework, no build step and no npm dependency.

```
Google Drive folder  ->  api/course.js  ->  public/app.js
(your files)             (reads names,      (home page and viewer;
                          holds the key)     files open from Drive)
```

## Your folder

```
Deep Dive into Product Design 1:1     <- paste this link
  UX Deep Dive                        <- becomes a tab
    Day 1 (21st Dec)                  <- becomes a day
      Mindset.pptx
      Session notes
    Day 2 - Personas                  <- "Personas" becomes the day's title
  UI Deep Dive
  🔒 Assignments                      <- a name starting with 🔒 is left out
```

You can also paste the link of a single course folder. Shortcuts work. Files outside a day folder appear under "More resources".

Leaving a 🔒 item out of the list does not change who can open it in Drive. Its Drive sharing decides that.

## Connect Google (once)

In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Google Drive API**. Then pick one:

**Private folder (recommended for notes about a mentee)**
1. Create a service account (IAM & Admin > Service Accounts), then add a JSON key to it.
2. Set `GOOGLE_SERVICE_ACCOUNT` to the whole content of that JSON file.
3. In Drive, share the course folder as Viewer with the service account's email and with your mentee's Google account.
4. A shortcut only points to a file, so share the original file with your mentee too.

Mentees must be signed in to Google. Safari and some privacy settings block signed-in previews; "Open in Drive" still works.

**Link-shared folder (simplest)**
1. Create an API key and restrict it to the Google Drive API.
2. Set `GOOGLE_API_KEY` to that key.
3. In Drive, set the folder to "Anyone with the link: Viewer". Do the same for the originals behind shortcuts.

Anyone who gets the link can then read the files, without signing in.

Never commit either value. Anyone who has a course link can see the names of its days and files.

## Run it

```
cp .env.example .env    # add one of the two values
npm run dev             # http://localhost:3000
npm test
```

Node 20.12 or later. To deploy, import the repository in Vercel, add the environment variable, and deploy.

## Change the branding

- Logo: `public/icon.svg`
- Colours and fonts: the variables at the top of `public/styles.css` (Resigna Trace, light theme)
- Name: `APP` in `public/app.js`, and the title and header in `public/index.html`

## Good to know

- New Drive files appear within about a minute.
- "Done" ticks are saved in the mentee's own browser, so you cannot see them and they do not follow them to another device.
