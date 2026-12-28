// Daybook's helper in your own Google account, for what its read-only account cannot do:
// saving chat files into your "Chat Docs" Drive folder, scheduling sessions in your calendar, and
// checking every 5 minutes for chat messages left unread, which then get an email reminder.
//
// 1. script.google.com > New project, paste this file over Code.gs, Save.
// 2. Run "setup" once and allow access. The log shows your upload secret.
// 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
// 4. In Vercel add CHAT_UPLOAD_URL (that URL) and CHAT_UPLOAD_SECRET (the secret), then redeploy.
//
// Scheduling needs the Calendar service: in the editor, Services (+) > Google Calendar API > Add.
// After changing this file: run "setup" again, then Deploy > Manage deployments > edit > New version.

const FOLDER_ID = '1kiOQkqom4Rkbn7ze9sktxDK1j4tMJuHy'; // "Chat Docs"
const REMIND_URL = 'https://daybook.akshayashokanpothan.com/api/remind';

function setup() {
  const store = PropertiesService.getScriptProperties();
  // The secret is shown only the first time, so it does not end up in later logs.
  if (!store.getProperty('SECRET')) {
    store.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
    Logger.log('CHAT_UPLOAD_SECRET: ' + store.getProperty('SECRET'));
  }
  Logger.log('Folder: ' + DriveApp.getFolderById(FOLDER_ID).getName());
  Calendar.Events.list('primary', { maxResults: 1 });
  Logger.log('Calendar: ready');
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === 'remind')
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('remind').timeBased().everyMinutes(5).create();
  Logger.log('Reminders: ' + remind());
}

// Daybook decides what is due and sends the email.
function remind() {
  const response = UrlFetchApp.fetch(REMIND_URL, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ secret: PropertiesService.getScriptProperties().getProperty('SECRET') }),
    muteHttpExceptions: true,
  });
  return response.getResponseCode() === 200 ? 'on' : 'not reached (' + response.getResponseCode() + ')';
}

function doPost(e) {
  const request = JSON.parse(e.postData.contents);
  if (request.secret !== PropertiesService.getScriptProperties().getProperty('SECRET')) return reply({ error: 'forbidden' });
  if (request.action === 'can') return reply({ sessions: typeof Calendar !== 'undefined' });
  if (request.action === 'session') return reply(schedule(request));
  const blob = Utilities.newBlob(Utilities.base64Decode(request.data), request.type, request.name);
  const file = folderFor(request.mentee).createFile(blob);
  return reply({ url: file.getUrl() });
}

// Adds the session with a Meet link and emails the mentee the invite.
function schedule(request) {
  const event = Calendar.Events.insert({
    summary: request.title,
    description: request.description,
    start: { dateTime: request.start },
    end: { dateTime: request.end },
    attendees: [{ email: request.mentee }],
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  }, request.calendar, { conferenceDataVersion: 1, sendUpdates: 'all' });
  return { id: event.id };
}

// One subfolder per mentee, shared with only that mentee, so nobody sees anyone else's files.
function folderFor(email) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const root = DriveApp.getFolderById(FOLDER_ID);
    const found = root.getFoldersByName(email);
    if (found.hasNext()) return found.next();
    const folder = root.createFolder(email);
    folder.addViewer(email);
    return folder;
  } finally {
    lock.releaseLock();
  }
}

const reply = (body) => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
