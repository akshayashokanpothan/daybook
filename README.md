# Daybook

A light learning platform for one-on-one mentorship. Paste a Google Drive folder link and the sessions appear day by day, each with its notes and slide deck.

Drive is the only storage. There is no database, no framework, no build step and no npm dependency.

```
Google Drive folder  ->  api/course.js  ->  public/app.js
(your files)             (reads names,      (home page; files
                          holds the key)     open in Drive)
```

## Your folder

```
Deep Dive into Product Design 1:1     <- paste this link
  UX Deep Dive                        <- becomes a course
    Day 1 (21st Dec)                  <- becomes a day
      Mindset.pptx
      Session notes
    Day 2 (22nd Dec) - Personas       <- "Personas" becomes the day's title
  UI Deep Dive
  Assignments                         <- each file or folder in it is one assignment (see below)
  Things to do                        <- each folder is one list; its Drive description holds the items
  🔒 Answers                          <- a name starting with 🔒 is left out
```

A day folder's description in Drive (right-click > File information > Details) becomes the line under its title. Course names and planned lengths are in `public/courses.js`.

An assignment folder holds its brief (a PDF or doc). Its Drive description sets the rest:

```
Due Monday, 28 December, 11:30 AM IST
• Read the brief | Open PDF
• Share the Figma link | View access for Akshay
```

The "Due" line starts a countdown, and each "•" line is a step to tick off, with an optional note after `|`. "Submit work" emails the mentee's link to the mentor through Resend: set `RESEND_API_KEY` (and `MENTOR_EMAIL` if it differs from `GOOGLE_CALENDAR_ID`).

You can also paste the link of a single course folder. Shortcuts work. Files outside a day folder appear under "More resources".

Leaving a 🔒 item out of the list does not change who can open it in Drive. Its Drive sharing decides that.

## Connect Google (once)

In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Google Drive API**. Then pick one:

**Private folder (recommended for notes about a mentee)**
1. Create a service account (IAM & Admin > Service Accounts), then add a JSON key to it.
2. Set `GOOGLE_SERVICE_ACCOUNT` to the whole content of that JSON file.
3. In Drive, share the course folder as Viewer with the service account's email and with your mentee's Google account.
4. A shortcut only points to a file, so share the original file with your mentee too.

Mentees must be signed in to that Google account to open files.

**Upcoming sessions (optional)**
1. Enable the **Google Calendar API** in the same project.
2. Share your calendar with the service account's email as "See all event details", and set `GOOGLE_CALENDAR_ID` to the calendar's ID (your email address for the main calendar).
3. Put the same `[Mentor & Mentee]` text in the event titles as in the course folder's name, spelled the same way.

Only the date, time, course and a **Join now** button for the next session are shown, never titles, guests or descriptions. The Meet link is visible to anyone who has the course link. Note that the service account can read every event on a calendar you share with it.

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

## Branding

Follows the Daybook brand kit v1.0. `public/tokens.css`, `public/logo.svg` and `public/favicon.svg` are copied from it unchanged.

## Good to know

- New Drive files appear within about a minute.
- "Completed" ticks are saved in the mentee's own browser, so you cannot see them and they do not follow them to another device.

## Email the mentee (optional)

`scripts/notify.gs` runs in your own Google account and sends through [Resend](https://resend.com). Every 15 minutes it checks for new notes, things to do and assignments, and for sessions moved, cancelled or added in the next 14 days. About an hour before a session it sends a reminder.

1. Open [script.google.com](https://script.google.com), create a project and paste in the file.
2. Set `COURSE_FOLDER`, `MENTEE` and `FROM` at the top. The domain in `FROM` must be verified in Resend.
3. Under **Project Settings > Script properties**, add `RESEND_API_KEY`.
4. Run `setup` once and allow access. Notes that are already there are not emailed.

You are copied on every email the mentee gets. Notes emails wait until the mentee can open the notes, and you are told if they cannot. Run `sendTest` to get each one yourself. Prefix an assignment with 🔒 while you are still writing it. To stop, delete the trigger under **Triggers**.

## Install as an app

Open your course link, then choose **Install app** in Chrome or Edge, or **Share > Add to Home Screen** on iPhone. The installed app opens on that course, and shows the last saved sessions when offline.

## v2: accounts and saved work (`/v2/`)

Google sign-in, saved submissions, progress, feedback and a private mentor-mentee chat. It stays a preview without accounts until these are set in Vercel:

- `GOOGLE_CLIENT_ID`: an OAuth web client with the site as an authorised JavaScript origin.
- `DATABASE_URL`: a Neon Postgres database (tables are created on first use).
- `MENTEES`: `email:courseFolderId`, comma separated.
- `MENTOR_EMAIL`: optional; defaults to `GOOGLE_CALENDAR_ID`.

Roles come from these settings and are checked on the server for saved work. The course listing itself (`/api/course`) stays open while the first version of the app is in use.
