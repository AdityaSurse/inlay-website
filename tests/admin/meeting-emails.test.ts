import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MeetingRecord } from "../../server/admin/data-repo.js";
import {
  buildMeetingEmail,
  buildMeetingIcs,
  buildMeetingSubject,
  type BuiltMeetingEmail,
  type MeetingEmailSender,
} from "../../server/admin/meeting-email.js";
import {
  buildCancelNotificationPlan,
  buildCreateNotificationPlan,
  buildUpdateNotificationPlan,
  dispatchMeetingNotifications,
  type MeetingEmailStatus,
  type MeetingNotificationRecipient,
  type MeetingNotificationRepo,
} from "../../server/admin/meeting-notifications.js";

const NOW_MS = Date.parse("2027-01-04T10:00:00.000Z");

const FOUNDERS: MeetingNotificationRecipient[] = [
  { id: "u1", name: "Aditya Surse", email: "aditya@inlay.solutions", is_active: true },
  { id: "u2", name: "Shravan Khedkar", email: "shravan@inlay.solutions", is_active: true },
  { id: "u3", name: "Amey Chatane", email: "amey@inlay.solutions", is_active: true },
  { id: "u4", name: "Aarav Patil", email: "aarav@inlay.solutions", is_active: false },
];

function makeMeeting(overrides: Partial<MeetingRecord> = {}): MeetingRecord {
  return {
    id: "m-1234",
    title: "Client call",
    starts_at: "2027-01-05T10:30:00.000Z", // 5 Jan 2027, 4:00 pm IST
    ends_at: "2027-01-05T11:30:00.000Z",   // 5 Jan 2027, 5:00 pm IST
    place: "Google Meet",
    meet_link: "https://meet.google.com/abc-defg-hij",
    client_id: "c1",
    notes: "TOP SECRET PRIVATE NOTES",
    decisions: "PRIVATE DECISIONS",
    created_by: "u1",
    attendee_ids: ["u1", "u2", "u3"],
    created_at: "2027-01-04T10:00:00.000Z",
    updated_at: "2027-01-04T10:00:00.000Z",
    archived_at: null,
    ...overrides,
  };
}

function makeFakeNotifyRepo(initialDailyCount = 0) {
  let seq = 0;
  let dailyCount = initialDailyCount;
  const rows = new Map<
    string,
    { id: string; key: string; userId: string; status: MeetingEmailStatus; type: "invite" | "update" | "cancel"; seq: number }
  >();
  const claimedKeys = new Set<string>();

  const repo: MeetingNotificationRepo = {
    async getMeetingSequence() {
      return seq;
    },
    async incrementMeetingSequence() {
      seq += 1;
      return seq;
    },
    async getActiveUsersByIds(ids) {
      return FOUNDERS.filter((f) => ids.includes(f.id) && f.is_active);
    },
    async getUserNameById(id) {
      return FOUNDERS.find((f) => f.id === id)?.name ?? null;
    },
    async getClientNameById(id) {
      return id === "c1" ? "Deccan <Logistics>" : null;
    },
    async getCombinedDailySendCount() {
      return dailyCount;
    },
    async claimEmailSlot(input) {
      if (claimedKeys.has(input.idempotencyKey)) return null;
      claimedKeys.add(input.idempotencyKey);
      const id = randomUUID();
      rows.set(id, {
        id,
        key: input.idempotencyKey,
        userId: input.userId,
        status: input.initialStatus,
        type: input.emailType,
        seq: input.sequence,
      });
      if (input.initialStatus === "pending") dailyCount += 1;
      return { id };
    },
    async updateEmailStatus(id, status) {
      const row = rows.get(id);
      if (row) {
        if (row.status === "pending" && status === "failed") dailyCount -= 1;
        row.status = status;
      }
    },
    async listFailedNotifications(_meetingId, ids) {
      return [...rows.values()]
        .filter((r) => r.status === "failed" && (!ids || ids.includes(r.id)))
        .map((r) => ({
          id: r.id,
          meeting_id: "m-1234",
          user_id: r.userId,
          email_type: r.type,
          sequence: r.seq,
        }));
    },
  };

  return { repo, rows, setDailyCount: (n: number) => { dailyCount = n; } };
}

describe("meeting email notifications", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("formats Indian time subjects accurately including UTC midnight rollover", () => {
    // 2027-01-05T10:30:00Z = 5 Jan, 4:00 pm IST
    expect(buildMeetingSubject("invite", "Client call", "2027-01-05T10:30:00.000Z")).toBe(
      "Meeting: Client call, 5 Jan, 4:00 pm",
    );
    // 2027-01-04T19:00:00Z = 5 Jan, 12:30 am IST
    expect(buildMeetingSubject("update", "Night sync", "2027-01-04T19:00:00.000Z")).toBe(
      "Updated: Night sync, 5 Jan, 12:30 am",
    );
    expect(buildMeetingSubject("cancel", "Client call", "2027-01-05T10:30:00.000Z")).toBe(
      "Cancelled: Client call, 5 Jan, 4:00 pm",
    );
  });

  it("creates valid ICS invites, updates with rising sequence, and cancels without VALARM", () => {
    const inviteIcs = buildMeetingIcs({
      meetingId: "m-1234",
      title: "Client call",
      startsAtIso: "2027-01-05T10:30:00.000Z",
      endsAtIso: "2027-01-05T11:30:00.000Z",
      place: "Studio",
      meetLink: "https://meet.google.com/abc",
      clientName: "Deccan",
      arrangedByName: "Aditya",
      recipientEmail: "shravan@inlay.solutions",
      recipientName: "Shravan",
      type: "invite",
      sequence: 0,
    });
    expect(inviteIcs).toContain("UID:m-1234@inlay.solutions");
    expect(inviteIcs).toContain("METHOD:REQUEST");
    expect(inviteIcs).toContain("SEQUENCE:0");
    expect(inviteIcs).toContain("TRIGGER:-PT30M");

    const cancelIcs = buildMeetingIcs({
      meetingId: "m-1234",
      title: "Client call",
      startsAtIso: "2027-01-05T10:30:00.000Z",
      endsAtIso: "2027-01-05T11:30:00.000Z",
      place: "Studio",
      meetLink: null,
      clientName: null,
      arrangedByName: "Aditya",
      recipientEmail: "shravan@inlay.solutions",
      recipientName: "Shravan",
      type: "cancel",
      sequence: 2,
    });
    expect(cancelIcs).toContain("METHOD:CANCEL");
    expect(cancelIcs).toContain("STATUS:CANCELLED");
    expect(cancelIcs).toContain("SEQUENCE:2");
    expect(cancelIcs).not.toContain("VALARM");
  });

  it("escapes HTML, omits private notes, and includes Join + Open dashboard buttons", () => {
    const built = buildMeetingEmail({
      meetingId: "m-1234",
      title: `Call <script>alert(1)</script>`,
      startsAtIso: "2027-01-05T10:30:00.000Z",
      endsAtIso: "2027-01-05T11:30:00.000Z",
      place: "Studio & Cafe",
      meetLink: "https://meet.google.com/abc",
      clientName: "Deccan <Logistics>",
      arrangedByName: "Aditya",
      recipientEmail: "shravan@inlay.solutions",
      recipientName: "Shravan",
      type: "invite",
      sequence: 0,
      idempotencyKey: "k1",
      from: "Inlay <hello@inlay.solutions>",
    });
    expect(built.html).not.toContain("<script>");
    expect(built.html).toContain("&lt;script&gt;");
    expect(built.html).toContain("Deccan &lt;Logistics&gt;");
    expect(built.html).toContain("Join meeting");
    expect(built.html).toContain("https://www.inlay.solutions/admin#meetings");
    expect(built.html).not.toContain("TOP SECRET PRIVATE NOTES");
    expect(built.text).toContain("4:00 pm");
    expect(built.text).not.toContain("TOP SECRET PRIVATE NOTES");
  });

  it("sends invites to every active attendee except the creator and ignores double clicks", async () => {
    const meeting = makeMeeting({ attendee_ids: ["u1", "u2", "u3", "u4"] }); // u4 is inactive
    const sent: BuiltMeetingEmail[] = [];
    const sender: MeetingEmailSender = { async send(m) { sent.push(m); } };
    const { repo } = makeFakeNotifyRepo();
    const env = { VERCEL_ENV: "production", CONTACT_FROM_EMAIL: "Inlay <hello@inlay.solutions>", RESEND_API_KEY: "re_test" };

    const plan = buildCreateNotificationPlan(meeting, "u1", NOW_MS);
    const first = await dispatchMeetingNotifications({ meeting, plan, actorId: "u1", nowMs: NOW_MS, repo, env, emailSender: sender });
    expect(first.map((r) => r.user_id)).toEqual(["u2", "u3"]);
    expect(first.every((r) => r.status === "sent")).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent.map((m) => m.to)).toEqual(["shravan@inlay.solutions", "amey@inlay.solutions"]);

    // Double click with exact same plan sends ZERO additional emails.
    const second = await dispatchMeetingNotifications({ meeting, plan, actorId: "u1", nowMs: NOW_MS, repo, env, emailSender: sender });
    expect(second).toHaveLength(0);
    expect(sent).toHaveLength(2);
  });

  it("handles material updates (old/new), added attendee (invite), removed attendee (cancel), notes-only, and past meetings", () => {
    const before = makeMeeting({ attendee_ids: ["u1", "u2"] });

    // Notes & decisions only -> zero emails
    const notesOnly = buildUpdateNotificationPlan(
      before,
      makeMeeting({ attendee_ids: ["u1", "u2"], notes: "Updated notes", decisions: "New decision" }),
      "u1",
      1,
      NOW_MS,
    );
    expect(notesOnly.plan).toHaveLength(0);
    expect(notesOnly.shouldIncrementSequence).toBe(false);

    // Meeting already over -> zero emails
    const past = makeMeeting({
      starts_at: "2027-01-01T10:00:00.000Z",
      ends_at: "2027-01-01T11:00:00.000Z",
    });
    expect(buildCreateNotificationPlan(past, "u1", NOW_MS)).toHaveLength(0);
    expect(buildCancelNotificationPlan(past, "u1", 1, NOW_MS)).toHaveLength(0);

    // Change title + place, remove u2, add u3
    const changed = makeMeeting({
      title: "New title",
      place: "Pune studio",
      attendee_ids: ["u1", "u3"],
    });
    const res = buildUpdateNotificationPlan(before, changed, "u1", 1, NOW_MS);
    expect(res.shouldIncrementSequence).toBe(true);
    expect(res.plan.find((p) => p.userId === "u2")?.type).toBe("cancel");
    expect(res.plan.find((p) => p.userId === "u3")?.type).toBe("invite");
    expect(res.plan.find((p) => p.userId === "u1")).toBeUndefined();

    // Update stayed attendee u2 with time change
    const timeMoved = makeMeeting({
      starts_at: "2027-01-05T12:00:00.000Z",
      ends_at: "2027-01-05T13:00:00.000Z",
      attendee_ids: ["u1", "u2"],
    });
    const upd = buildUpdateNotificationPlan(before, timeMoved, "u1", 1, NOW_MS);
    const u2Item = upd.plan.find((p) => p.userId === "u2");
    expect(u2Item?.type).toBe("update");
    expect(u2Item?.sequence).toBe(1);
    expect(u2Item?.changes?.[0]?.label).toBe("Time");
  });

  it("handles failed sends without throwing and enforces combined daily limit", async () => {
    const meeting = makeMeeting({ attendee_ids: ["u1", "u2"] });
    const sender: MeetingEmailSender = {
      async send() {
        throw new Error("Resend timeout");
      },
    };
    const { repo, setDailyCount } = makeFakeNotifyRepo(0);
    const env = { VERCEL_ENV: "production", CONTACT_FROM_EMAIL: "Inlay <hello@inlay.solutions>", RESEND_API_KEY: "re_test" };
    vi.spyOn(console, "error").mockImplementation(() => {});

    const plan = buildCreateNotificationPlan(meeting, "u1", NOW_MS);
    const failed = await dispatchMeetingNotifications({ meeting, plan, actorId: "u1", nowMs: NOW_MS, repo, env, emailSender: sender });
    expect(failed[0]?.status).toBe("failed");

    // Combined daily limit reached (80 emails across enquiries + meeting_emails)
    setDailyCount(80);
    const skippedMeeting = makeMeeting({ id: "m-limit", attendee_ids: ["u1", "u2"] });
    const skippedPlan = buildCreateNotificationPlan(skippedMeeting, "u1", NOW_MS);
    const skipped = await dispatchMeetingNotifications({
      meeting: skippedMeeting,
      plan: skippedPlan,
      actorId: "u1",
      nowMs: NOW_MS,
      repo,
      env,
      emailSender: { async send() { throw new Error("Should not send"); } },
    });
    expect(skipped[0]?.status).toBe("skipped");
  });

  it("does not send real emails or log addresses outside production", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const meeting = makeMeeting({ attendee_ids: ["u1", "u2"] });
    let called = false;
    const sender: MeetingEmailSender = { async send() { called = true; } };
    const { repo } = makeFakeNotifyRepo();

    const plan = buildCreateNotificationPlan(meeting, "u1", NOW_MS);
    const results = await dispatchMeetingNotifications({
      meeting,
      plan,
      actorId: "u1",
      nowMs: NOW_MS,
      repo,
      env: { VERCEL_ENV: "preview", CONTACT_FROM_EMAIL: "Inlay <hello@inlay.solutions>" },
      emailSender: sender,
    });
    expect(called).toBe(false);
    expect(results[0]?.status).toBe("dry_run");
    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("shravan@inlay.solutions");
    expect(logged).not.toContain("Client call");
  });
});
