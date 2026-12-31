import { z } from "zod";
import type { AdminEnquiriesRepository } from "./enquiries-admin-repo.js";
import { dateKeySchema, uuidSchema } from "./schemas.js";

const convertEnquirySchema = z
  .object({
    business_name: z.string().trim().min(1).max(200),
    contact_person: z.string().trim().max(150).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z
      .union([z.string().trim().max(254).pipe(z.email()), z.null()])
      .optional(),
    owner_id: uuidSchema.nullable().optional(),
    next_follow_up: dateKeySchema.nullable().optional(),
    notes: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

const appendNoteSchema = z
  .object({
    client_id: uuidSchema,
  })
  .strict();

export interface EnquiryRouteInput {
  method: string;
  path: string;
  actorId: string;
  nowMs: number;
  enquiriesRepo: AdminEnquiriesRepository;
  readJson: () => Promise<{ ok: true; data: unknown } | { ok: false; response: Response }>;
  json: (
    status: number,
    body: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ) => Response;
}

function firstZodIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request data.";
  if (issue.code === "unrecognized_keys") {
    return `Unknown field(s): ${issue.keys.join(", ")}.`;
  }
  const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

/**
 * Handles protected Phase 8 website enquiry routes inside api/admin.ts:
 * - GET  /api/admin/enquiries
 * - POST /api/admin/enquiries/:id/convert
 * - POST /api/admin/enquiries/:id/append-note
 * - POST /api/admin/enquiries/:id/spam
 * - POST /api/admin/enquiries/:id/handled
 *
 * Always called AFTER the shared session + must_change_password gate.
 * Never logs enquiry names, emails, or messages.
 */
export async function dispatchAdminEnquiriesRoute(
  input: EnquiryRouteInput,
): Promise<Response | null> {
  const { method, path, actorId, nowMs, enquiriesRepo, readJson, json } = input;
  const segments = path.split("/").filter(Boolean);
  if (segments[0] !== "enquiries") return null;

  // GET /api/admin/enquiries
  if (segments.length === 1) {
    if (method !== "GET") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "GET" },
      );
    }
    const result = await enquiriesRepo.listNewProductionEnquiries();
    return json(200, { ok: true, items: result.items, count: result.count });
  }

  // Action routes: /enquiries/:id/<action>
  if (segments.length === 3) {
    const idCheck = uuidSchema.safeParse(segments[1]);
    if (!idCheck.success) {
      return json(400, {
        ok: false,
        error: "validation_error",
        message: "Invalid enquiry ID.",
      });
    }
    const enquiryId = idCheck.data;
    const action = segments[2];

    if (
      action !== "convert" &&
      action !== "append-note" &&
      action !== "spam" &&
      action !== "handled"
    ) {
      return null;
    }

    if (method !== "POST") {
      return json(
        405,
        { ok: false, error: "method_not_allowed", message: "Method not allowed." },
        { Allow: "POST" },
      );
    }

    if (action === "convert") {
      const parsedBody = await readJson();
      if (!parsedBody.ok) return parsedBody.response;
      const v = convertEnquirySchema.safeParse(parsedBody.data);
      if (!v.success) {
        return json(400, {
          ok: false,
          error: "validation_error",
          message: firstZodIssue(v.error),
        });
      }
      const result = await enquiriesRepo.convertEnquiryToClient(
        enquiryId,
        v.data,
        actorId,
        nowMs,
      );
      if (result.outcome === "not_found") {
        return json(404, {
          ok: false,
          error: "not_found",
          message: "Enquiry not found.",
        });
      }
      if (result.outcome === "already_converted") {
        return json(409, {
          ok: false,
          error: "already_converted",
          message: "This enquiry was already added as a client.",
          current: result.client,
        });
      }
      if (result.outcome === "already_handled") {
        return json(409, {
          ok: false,
          error: "already_handled",
          message: `This enquiry was already marked as ${result.status}.`,
        });
      }
      return json(201, { ok: true, item: result.client });
    }

    if (action === "append-note") {
      const parsedBody = await readJson();
      if (!parsedBody.ok) return parsedBody.response;
      const v = appendNoteSchema.safeParse(parsedBody.data);
      if (!v.success) {
        return json(400, {
          ok: false,
          error: "validation_error",
          message: firstZodIssue(v.error),
        });
      }
      const result = await enquiriesRepo.appendEnquiryMessageToClient(
        enquiryId,
        v.data.client_id,
        actorId,
        nowMs,
      );
      if (result.outcome === "not_found") {
        return json(404, {
          ok: false,
          error: "not_found",
          message:
            result.which === "enquiry"
              ? "Enquiry not found."
              : "Matching client not found.",
        });
      }
      if (result.outcome === "already_handled") {
        return json(409, {
          ok: false,
          error: "already_handled",
          message: `This enquiry was already marked as ${result.status}.`,
        });
      }
      return json(200, { ok: true, item: result.client });
    }

    // spam or handled
    const nextStatus = action === "spam" ? "spam" : "contacted";
    const result = await enquiriesRepo.updateProductionEnquiryStatus(
      enquiryId,
      nextStatus,
      actorId,
      nowMs,
    );
    if (result.outcome === "not_found") {
      return json(404, {
        ok: false,
        error: "not_found",
        message: "Enquiry not found.",
      });
    }
    return json(200, { ok: true, id: result.id, status: result.status });
  }

  return null;
}
