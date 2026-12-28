// Daybook chat files. Saves a file sent in chat into your "Chat Docs" Drive folder and returns its link.
// Runs in your own Google account, because Daybook's read-only Drive account cannot store files.
//
// 1. script.google.com > New project, paste this file over Code.gs, Save.
// 2. Run "setup" once and allow access. The log shows your upload secret.
// 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the web app URL.
// 4. In Vercel add CHAT_UPLOAD_URL (that URL) and CHAT_UPLOAD_SECRET (the secret), then redeploy.

const FOLDER_ID = '1kiOQkqom4Rkbn7ze9sktxDK1j4tMJuHy'; // "Chat Docs"

function setup() {
  const store = PropertiesService.getScriptProperties();
  if (!store.getProperty('SECRET')) store.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  Logger.log('Folder: ' + DriveApp.getFolderById(FOLDER_ID).getName());
  Logger.log('CHAT_UPLOAD_SECRET: ' + store.getProperty('SECRET'));
}

function doPost(e) {
  const request = JSON.parse(e.postData.contents);
  if (request.secret !== PropertiesService.getScriptProperties().getProperty('SECRET')) return reply({ error: 'forbidden' });
  const blob = Utilities.newBlob(Utilities.base64Decode(request.data), request.type, request.name);
  const file = folderFor(request.mentee).createFile(blob);
  return reply({ url: file.getUrl() });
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
