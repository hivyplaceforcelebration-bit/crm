export type Preferences = { partner: string; city: string; food: string; cake: string }

// Only explicitly labelled reservation fields may leave the CRM.
export function preferencesFrom(notes?: string | null): Preferences {
  const fields: Preferences = { partner: "", city: "", food: "", cake: "" }
  for (const line of (notes || "").split(/\r?\n/)) {
    const match = line.match(/^\s*\*?(partner(?: name)?|(?:customer )?city|food preference|cake):\*?\s*(.+)$/i)
    if (!match) continue
    const label = match[1].toLowerCase()
    const key = label.startsWith("partner") ? "partner" : label.endsWith("city") ? "city" : label === "cake" ? "cake" : "food"
    fields[key] ||= match[2].trim()
  }
  return fields
}

export function preferenceLines(fields: Partial<Preferences>, lead = false) {
  const clean = (value?: string) => value?.replace(/[\r\n]+/g, " ").trim()
  return [
    fields.partner && (lead ? "Partner Name: " : "Partner: ") + clean(fields.partner),
    fields.city && (lead ? "City: " : "Customer city: ") + clean(fields.city),
    fields.food && "Food preference: " + clean(fields.food),
    fields.cake && "Cake: " + clean(fields.cake),
  ].filter(Boolean).join("\n")
}
