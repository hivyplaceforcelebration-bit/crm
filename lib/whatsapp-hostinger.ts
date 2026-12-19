import "server-only"

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const localHivySender = join(homedir(), ".cafe-wa-test/hivy/send.mjs")
export const hivySender = existsSync(localHivySender) ? localHivySender : join(homedir(), "../..", ".cafe-wa-test/hivy/send.mjs")

export function sendFromHostinger(toPhone: string, text: string, attachment?: { pdfBase64: string; filename: string }): Promise<boolean> {
  const digits = toPhone.replace(/\D/g, "")
  const phone = digits.length === 10 ? "91" + digits : digits
  if (!/^[1-9]\d{9,14}$/.test(phone)) return Promise.resolve(false)
  return new Promise((resolve) => {
    const worker = spawn("/usr/bin/flock", [
      "-w", "10", hivySender + ".lock", "/opt/alt/alt-nodejs22/root/bin/node", "--v8-pool-size=1", hivySender,
    ], { stdio: ["pipe", "ignore", "ignore"], timeout: 35000, env: { ...process.env, UV_THREADPOOL_SIZE: "1" } })
    worker.once("error", () => resolve(false))
    worker.stdin.on("error", () => resolve(false))
    worker.once("close", (code) => {
      if (code !== 0) console.error("Hostinger HIVY WhatsApp send failed", code)
      resolve(code === 0)
    })
    worker.stdin.end(JSON.stringify({ phone, text, ...attachment }))
  })
}

export async function sendInvoicePdf(phone: string, invoiceNumber: string, pdf: Buffer) {
  const number = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "-") || "invoice"
  if (!existsSync(hivySender)) return false
  return sendFromHostinger(phone, `Your booking invoice ${invoiceNumber} is attached.`, {
    pdfBase64: pdf.toString("base64"),
    filename: `${number}.pdf`,
  })
}
