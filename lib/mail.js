const FROM = 'Daybook by Akshay Ashokan Pothan <daybook@mail.akshayashokanpothan.com>';
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SITE = 'https://daybook.akshayashokanpothan.com/';
const INK = 'font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#0F1D4D';
const ROW = { old: 'color:#64748B;text-decoration:line-through', big: 'font-weight:700;color:#2563EB;font-size:18px', link: 'color:#2563EB', text: 'margin-top:4px;white-space:pre-line' };

// The same look as the emails scripts/notify.gs sends. Tables and inline styles, because mail apps
// ignore most other layout. `rows` are [text, style] pairs for the bordered box under the line.
// `art` is a full-width picture (880 x 560) to show on top instead of the usual one.
export function template({ tag, heading, line, rows = [], button, href, art }) {
  const box = rows.length ? `<div style="border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin:0 0 16px;text-align:left;font-size:15px;overflow-wrap:anywhere;word-break:break-word">${rows.map(([text, style = 'text']) => `<div style="${ROW[style]}">${esc(text)}</div>`).join('')}</div>` : '';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFF"><tr><td align="center" style="padding:24px 12px">'
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;${INK}">`
    + (art
      ? `<tr><td align="center" style="background:#0F1D4D;border-radius:15px 15px 0 0;line-height:0"><img src="${SITE}${esc(art)}" width="438" alt="" style="display:block;width:100%;height:auto;border-radius:15px 15px 0 0"></td></tr>`
      : `<tr><td align="center" style="background:#DBEAFE;border-radius:15px 15px 0 0;padding:16px 0 0;line-height:0"><img src="${SITE}email-kid.png" width="196" height="147" alt=""></td></tr>`)
    + '<tr><td align="center" style="padding:22px 24px 24px;font-size:16px;line-height:1.55">'
    + `<span style="display:inline-block;background:#DBEAFE;color:#1D4ED8;font:bold 12px/1 Menlo,Consolas,monospace;padding:7px 10px;border-radius:8px">${esc(tag)}</span>`
    + `<h1 style="font-size:22px;line-height:1.25;margin:14px 0 8px">${esc(heading)}</h1><p style="margin:0 0 16px">${esc(line)}</p>${box}`
    + `<a href="${esc(href)}" style="display:block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 24px;border-radius:12px">${esc(button)}</a>`
    + '</td></tr></table>'
    + `<div style="margin-top:16px;${INK};font-weight:700;font-size:19px"><img src="${SITE}email-logo.png" width="28" height="21" alt="" style="vertical-align:-3px;margin-right:8px">Daybook</div>`
    + '<div style="font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#64748B;font-size:13px;line-height:1.6">A little better, every day.<br>Daybook by Akshay Ashokan Pothan</div>'
    + '</td></tr></table>';
}

// One email in the Daybook design, with a plain-text copy. Returns false instead of failing: the work is already saved.
// Mail of one kind has one subject, and points at the same made-up first message, so it lands in one thread.
export const threadOf = (subject) => ({ References: `<daybook.${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@mail.akshayashokanpothan.com>` });

export async function send({ to, subject, lines, link, card }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject,
        headers: threadOf(subject),
        text: `${lines.join('\n\n')}\n\n${link}`,
        html: template({ href: link, ...card }),
      }),
    });
    if (!res.ok) console.error('mail', res.status, await res.text());
    return res.ok;
  } catch (error) {
    console.error('mail', error.message);
    return false;
  }
}
