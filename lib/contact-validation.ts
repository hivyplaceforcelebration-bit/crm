import { foodOptions } from "./booking-form-options"
import { z } from "zod"
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable().transform((s) => s || undefined)
export const contactFields = {
  name: z.string().trim().min(1, "Enter a name").max(120),
  phone: z.string().trim().max(40).transform((s) => s.replace(/[\s().-]/g, "")).refine((s) => /^\+?[1-9]\d{6,14}$/.test(s), "Enter a valid phone number"),
  email: z.union([z.string().trim().email().max(254), z.literal("")]).optional().nullable().transform((s) => s || undefined),
}
export const leadInput = z.object({
  ...contactFields,
  partner: optionalText(120), city: optionalText(120), food: z.enum(foodOptions).optional(),
  whatsapp_number: optionalText(40),
  occasion_type: z.string().trim().min(1).max(80).default("other"),
  preferred_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s, "Choose a valid date"), z.literal("")]).optional().nullable().transform((s) => s || undefined),
  preferred_time: optionalText(80), package_name: optionalText(160),
  outlet: z.union([z.enum(["Surat", "Vadodara"]), z.literal("")]).optional().nullable().transform((s) => s || undefined),
  status: z.enum(["new", "contacted", "qualified", "converted", "lost"]).default("new"),
  lead_source: z.string().trim().min(1).max(80).default("website"),
  enquiry_channel: z.string().trim().min(1).max(80).default("form"),
  budget_range: optionalText(80), notes: optionalText(4000), source_domain: optionalText(253),
})
export const customerInput = z.object({
  ...contactFields, city: z.enum(["Surat", "Vadodara"]).default("Surat"),
  source: z.string().trim().min(1).max(80).default("walk-in"), notes: optionalText(4000),
  consent_whatsapp: z.boolean().default(false), occasions: z.array(z.string().max(80)).max(30).default([]),
})
