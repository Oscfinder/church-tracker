import { EMAIL_PATTERN } from "./auth-types";

// The pure part of email notifications: validating an address, building the messages, and talking to Resend.
// No database and no Next.js here, so it can be tested on its own (see lib/email.ts and lib/notify.ts for the rest).

export type EmailType = "leader_assignment" | "pastoral_assignment" | "pastoral_care" | "welcome" | "password_reset" | "other";
export type EmailStatus = "sent" | "failed" | "skipped" | "preview";
/** Why an email was skipped or only previewed. */
export type EmailReason = "no_email" | "no_leader" | "unchanged" | "demo" | "no_key" | "invalid_email" | "not_configured" | "duplicate";

export type Message = { subject: string; text: string; html: string };
export type Outgoing = Message & { to: string };
export type Delivery = { status: "sent" | "failed" | "preview"; reason?: EmailReason; error?: string; providerId?: string };
export type DeliveryConfig = { apiKey?: string; from?: string; demo: boolean };

/** An optional email address: empty is fine, anything else must look like an address. The address is stored lower-case. */
export function cleanEmail(raw: string): { email: string | null; invalid: boolean } {
  const t = raw.trim();
  if (!t) return { email: null, invalid: false };
  return EMAIL_PATTERN.test(t) && t.length <= 254 ? { email: t.toLowerCase(), invalid: false } : { email: null, invalid: true };
}

/**
 * Send one message through Resend's HTTP API. In demo mode, or with no RESEND_API_KEY, nothing is sent (status "preview").
 * Never throws: a failure comes back as status "failed" with the provider's message, so the caller's save can still succeed.
 * Nothing here adds tracking: no pixels, no rewritten links. (Resend's own open/click tracking is a per-domain setting; leave it off.)
 */
export async function deliver(msg: Outgoing, cfg: DeliveryConfig, doFetch: typeof fetch = fetch, timeoutMs = 10_000): Promise<Delivery> {
  if (cfg.demo) return { status: "preview", reason: "demo" };
  if (!cfg.apiKey) return { status: "preview", reason: "no_key" };
  if (!cfg.from) return { status: "failed", error: "EMAIL_FROM is not set" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await doFetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: cfg.from, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
      signal: controller.signal,
    });
    const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!res.ok) return { status: "failed", error: body?.message ?? `Resend answered with HTTP ${res.status}` };
    return { status: "sent", providerId: body?.id };
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return { status: "failed", error: aborted ? "Timed out waiting for Resend" : e instanceof Error ? e.message : "Could not reach Resend" };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** Escape text before it goes into HTML. */
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const base = (appUrl: string) => appUrl.replace(/\/+$/, "");

export type PersonInfo = { name: string; phone: string | null; email: string | null };

/** The church header: logo and name. The logo is served publicly from the app (public/logo.png). */
const header = (appUrl: string) =>
  `<table style="border-collapse:collapse;margin:0 0 16px"><tbody><tr>` +
  `<td style="padding:0 12px 0 0"><img src="${esc(base(appUrl))}/logo.png" alt="TCN Satellite" width="48" height="48" style="display:block;border:0"></td>` +
  `<td style="font-size:18px;font-weight:bold;letter-spacing:.5px;color:#2a3f8f">TCN SATELLITE</td></tr></tbody></table>`;
const wrap = (inner: string, appUrl: string) =>
  `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1c1b19">${header(appUrl)}${inner}</div>`;
const details = (p: PersonInfo, group?: string) =>
  `<table style="border-collapse:collapse;margin:12px 0"><tbody>` +
  [["Name", p.name], ["Phone", p.phone || "Not given"], ["Email", p.email || "Not given"], ...(group ? [["Assigned to", group]] : [])]
    .map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#6f6e69">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join("") +
  `</tbody></table>`;
const detailsText = (p: PersonInfo, group?: string) =>
  [`Name: ${p.name}`, `Phone: ${p.phone || "Not given"}`, `Email: ${p.email || "Not given"}`, ...(group ? [`Assigned to: ${group}`] : [])].join("\n");

/** To a leader: someone was added to their virtual cell, home cell or homogeneous group. Asks them to follow the person up, with a link to their Follow-ups page. */
export function assignmentMessage(a: { leaderName: string; person: PersonInfo; groupName: string; groupLabel: string; appUrl: string; groupId: string }): Message {
  const group = `${a.groupName} (${a.groupLabel})`;
  const url = `${base(a.appUrl)}/follow-ups?group=${encodeURIComponent(a.groupId)}`;
  const subject = `New person in ${a.groupName}: ${a.person.name}`;
  const text = `TCN SATELLITE\n\nHi ${firstName(a.leaderName)},\n\n${a.person.name} has been added to ${group}. Please follow them up and get in touch with them soon.\n\n${detailsText(a.person, group)}\n\nOpen your follow-ups: ${url}\n\nThank you for caring for our people.`;
  const html = wrap(`<p>Hi ${esc(firstName(a.leaderName))},</p><p>${esc(a.person.name)} has been added to <strong>${esc(group)}</strong>. Please follow them up and get in touch with them soon.</p>${details(a.person, group)}<p><a href="${esc(url)}">Open your follow-ups</a></p><p>Thank you for caring for our people.</p>`, a.appUrl);
  return { subject, text, html };
}

/** To the Pastoral Care address when a first timer is registered. */
export function pastoralCareMessage(a: { person: PersonInfo; appUrl: string }): Message {
  const url = `${base(a.appUrl)}/follow-ups?type=pastoral_care`;
  const subject = `New first timer registered: ${a.person.name}`;
  const text = `TCN SATELLITE\n\nHello,\n\nA new first timer has been registered. Pastoral Care is the first to follow them up: please call or message them and welcome them.\n\n${detailsText(a.person)}\n\nOpen the Pastoral Care follow-ups: ${url}\n\nThank you.`;
  const html = wrap(`<p>Hello,</p><p>A new first timer has been registered. Pastoral Care is the first to follow them up: please call or message them and welcome them.</p>${details(a.person)}<p><a href="${esc(url)}">Open the Pastoral Care follow-ups</a></p><p>Thank you.</p>`, a.appUrl);
  return { subject, text, html };
}

/** To someone who asked to reset their password. One link, no tracking. */
export function passwordResetMessage(a: { name: string; url: string; minutes: number; appUrl: string }): Message {
  const first = firstName(a.name);
  const subject = "Reset your password";
  const text = `TCN SATELLITE\n\nHi ${first},\n\nSomeone (hopefully you) asked to reset the password for your Church Growth Tracker login. Use this link to choose a new one. It works once and expires in ${a.minutes} minutes:\n\n${a.url}\n\nIf you did not ask for this, ignore this email: your password has not changed.`;
  const html = wrap(`<p>Hi ${esc(first)},</p><p>Someone (hopefully you) asked to reset the password for your Church Growth Tracker login. Use this link to choose a new one. It works once and expires in ${a.minutes} minutes.</p><p><a href="${esc(a.url)}">Choose a new password</a></p><p>If you did not ask for this, ignore this email: your password has not changed.</p>`, a.appUrl);
  return { subject, text, html };
}

/** To the newcomer: short and warm. No links, no images, nothing to track. */
export function welcomeMessage(name: string, appUrl: string): Message {
  const first = firstName(name);
  const subject = `Welcome, ${first}!`;
  const text = `TCN SATELLITE\n\nHi ${first},\n\nWelcome, and thank you for worshipping with us. We are so glad you came!\n\nSomeone from our team will reach out to you soon, and we would love to see you again.\n\nWith love,\nYour church family`;
  const html = wrap(`<p>Hi ${esc(first)},</p><p>Welcome, and thank you for worshipping with us. We are so glad you came!</p><p>Someone from our team will reach out to you soon, and we would love to see you again.</p><p>With love,<br>Your church family</p>`, appUrl);
  return { subject, text, html };
}

// ---------------------------------------------------------------------------
// Assignment emails (round 1b). No address is ever included. One summary email per recipient when several people are assigned in one action.
// ---------------------------------------------------------------------------

export type AssignedPerson = { id: string; name: string; phone: string | null; visitDate: string; pastoralName?: string | null };
const personUrl = (appUrl: string, id: string) => `${base(appUrl)}/people/${encodeURIComponent(id)}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** To a Pastoral Care member or Coordinator: someone was assigned to them. Name, phone, visit date, "make first contact within 3 days", and a link to the person. */
export function pastoralAssignedMessage(a: { recipientName: string; people: AssignedPerson[]; appUrl: string }): Message {
  const first = firstName(a.recipientName);
  const one = a.people.length === 1;
  const subject = one ? `${a.people[0].name} has been assigned to you` : `${a.people.length} people have been assigned to you`;
  const lead = one ? "has been assigned to you for Pastoral Care." : "have been assigned to you for Pastoral Care.";
  const names = a.people.map((p) => p.name).join(", ");
  const blockText = a.people.map((p) => `Name: ${p.name}\nPhone: ${p.phone || "Not given"}\nFirst visit: ${fmtLongDate(p.visitDate)}\nOpen: ${personUrl(a.appUrl, p.id)}`).join("\n\n");
  const text = `TCN SATELLITE\n\nHi ${first},\n\n${one ? a.people[0].name : names} ${lead} Please make first contact within 3 days.\n\n${blockText}\n\nThank you for caring for our people.`;
  const blockHtml = a.people.map((p) =>
    `<table style="border-collapse:collapse;margin:12px 0"><tbody>` +
    [["Name", p.name], ["Phone", p.phone || "Not given"], ["First visit", fmtLongDate(p.visitDate)]].map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#6f6e69">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join("") +
    `</tbody></table><p style="margin:0 0 12px"><a href="${esc(personUrl(a.appUrl, p.id))}">Open ${esc(p.name)}</a></p>`).join("");
  const html = wrap(`<p>Hi ${esc(first)},</p><p>${esc(one ? a.people[0].name : names)} ${lead} Please make first contact within 3 days.</p>${blockHtml}<p>Thank you for caring for our people.</p>`, a.appUrl);
  return { subject, text, html };
}

/** To a virtual cell leader: someone joined their virtual cell. Name, phone, visit date, the Pastoral Care person (or "not yet assigned"), and a link. */
export function cellJoinedMessage(a: { leaderName: string; people: (AssignedPerson & { cellName?: string })[]; appUrl: string }): Message {
  const first = firstName(a.leaderName);
  const one = a.people.length === 1;
  const subject = one ? `${a.people[0].name} has joined your virtual cell` : `${a.people.length} ${plural(a.people.length, "person has", "people have")} joined your virtual cell`;
  const lead = one ? "has joined your virtual cell." : "have joined your virtual cell.";
  const names = a.people.map((p) => p.name).join(", ");
  const pc = (p: AssignedPerson) => p.pastoralName || "Not yet assigned";
  const blockText = a.people.map((p) => `Name: ${p.name}\nPhone: ${p.phone || "Not given"}\nFirst visit: ${fmtLongDate(p.visitDate)}\nPastoral Care: ${pc(p)}\nOpen: ${personUrl(a.appUrl, p.id)}`).join("\n\n");
  const text = `TCN SATELLITE\n\nHi ${first},\n\n${one ? a.people[0].name : names} ${lead}\n\n${blockText}\n\nThank you for caring for our people.`;
  const blockHtml = a.people.map((p) =>
    `<table style="border-collapse:collapse;margin:12px 0"><tbody>` +
    [["Name", p.name], ["Phone", p.phone || "Not given"], ["First visit", fmtLongDate(p.visitDate)], ["Pastoral Care", pc(p)]].map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#6f6e69">${esc(k)}</td><td style="padding:2px 0">${esc(v)}</td></tr>`).join("") +
    `</tbody></table><p style="margin:0 0 12px"><a href="${esc(personUrl(a.appUrl, p.id))}">Open ${esc(p.name)}</a></p>`).join("");
  const html = wrap(`<p>Hi ${esc(first)},</p><p>${esc(one ? a.people[0].name : names)} ${lead}</p>${blockHtml}<p>Thank you for caring for our people.</p>`, a.appUrl);
  return { subject, text, html };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** 2026-12-20 -> "20 December 2026" (no time zones involved). */
function fmtLongDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
}
