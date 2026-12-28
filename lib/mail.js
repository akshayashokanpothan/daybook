const FROM = 'Daybook by Akshay Ashokan Pothan <daybook@mail.akshayashokanpothan.com>';
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// A plain note with one link. Returns false instead of failing: the work is already saved.
export async function send({ to, subject, lines, link }) {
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
        text: `${lines.join('\n\n')}\n\n${link}`,
        html: `${lines.map((line) => `<p>${esc(line)}</p>`).join('')}<p><a href="${esc(link)}">${esc(link)}</a></p>`,
      }),
    });
    if (!res.ok) console.error('mail', res.status, await res.text());
    return res.ok;
  } catch (error) {
    console.error('mail', error.message);
    return false;
  }
}
