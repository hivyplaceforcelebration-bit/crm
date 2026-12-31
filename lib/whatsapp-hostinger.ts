import "server-only"
import { spawn } from "node:child_process"
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

export type WhatsAppOutlet = "Surat" | "Vadodara"
export function whatsappOutlet(value?: string): WhatsAppOutlet {
  if (value !== "Surat" && value !== "Vadodara") throw new Error("Choose Surat or Vadodara")
  return value
}
const roots = [homedir(), resolve(homedir(), "../..")].map((p) => join(p, ".cafe-wa-test"))
const root = roots.find((p) => existsSync(join(p, "crm-worker.mjs"))) || roots[0]
const workerPath = join(root, "crm-worker.mjs")
const nodePath = "/opt/alt/alt-nodejs22/root/bin/node"
export function hostingerWhatsAppAvailable() { return existsSync(workerPath) && existsSync(nodePath) }
function folder(outlet: WhatsAppOutlet) { return outlet === "Surat" ? "hivy" : "vadodara" }
export type PairingState = { status: string; qr: string | null; phoneNumber?: string | null; error?: string; expiresAt?: number }

export function hostingerSession(outlet: WhatsAppOutlet): PairingState {
  const dir = join(root, folder(outlet))
  try {
    const state = JSON.parse(readFileSync(join(dir, "pairing.json"), "utf8")) as PairingState
    if (["STARTING", "QR", "CONNECTING"].includes(state.status)) {
      if (!state.expiresAt || state.expiresAt < Date.now()) return { status: "EXPIRED", qr: null, error: "QR session expired. Try again." }
      return state
    }
    if (["ERROR", "LOGGED_OUT", "EXPIRED", "DISCONNECTED"].includes(state.status)) return { ...state, qr: null }
    if (state.status === "CONNECTED") return { ...state, status: "PAIRED", qr: null }
  } catch { /* Preserve any existing saved session. */ }
  try {
    const creds = JSON.parse(readFileSync(join(dir, "session/creds.json"), "utf8"))
    const phoneNumber = creds.me?.id?.split(":")[0]?.split("@")[0]
    if (phoneNumber) return { status: "PAIRED", qr: null, phoneNumber }
  } catch { /* Not paired. */ }
  return { status: "DISCONNECTED", qr: null }
}

export function startHostingerPairing(outlet: WhatsAppOutlet): void {
  if (!hostingerWhatsAppAvailable()) throw new Error("Hostinger WhatsApp service is not installed")
  mkdirSync(join(root, folder(outlet)), { recursive: true, mode: 0o700 })
  const previous = hostingerSession(outlet)
  if (["STARTING", "QR", "CONNECTING"].includes(previous.status)) return
  const statePath = join(root, folder(outlet), "pairing.json")
  const tempPath = statePath + ".start.tmp"
  writeFileSync(tempPath, JSON.stringify({ status: "STARTING", qr: null, expiresAt: Date.now() + 105000 }), { mode: 0o600 })
  renameSync(tempPath, statePath)
  const child = spawn("/usr/bin/flock", ["-w", "5", join(root, folder(outlet), "send.mjs.lock"), nodePath, "--v8-pool-size=1", workerPath, "pair", outlet], {
    detached: true, stdio: "ignore", env: { ...process.env, UV_THREADPOOL_SIZE: "1" },
  })
  child.on("error", () => {})
  child.unref()
}

function runWorker(mode: "send" | "disconnect", outlet: WhatsAppOutlet, payload: object = {}): Promise<boolean> {
  if (!hostingerWhatsAppAvailable()) return Promise.resolve(false)
  return new Promise((resolveResult) => {
    const child = spawn("/usr/bin/flock", ["-w", "5", join(root, folder(outlet), "send.mjs.lock"), nodePath, "--v8-pool-size=1", workerPath, mode, outlet], {
      stdio: ["pipe", "ignore", "ignore"], timeout: 40000, env: { ...process.env, UV_THREADPOOL_SIZE: "1" },
    })
    child.on("error", () => { console.error("WhatsApp worker start failed", mode, outlet); resolveResult(false) })
    child.stdin.on("error", () => resolveResult(false))
    child.on("close", (code, signal) => {
      if (code !== 0) console.error("WhatsApp worker failed", mode, outlet, code, signal)
      resolveResult(code === 0)
    })
    child.stdin.end(JSON.stringify(payload))
  })
}
export function disconnectHostinger(outlet: WhatsAppOutlet) { return runWorker("disconnect", outlet) }
export function sendFromHostinger(toPhone: string, text: string, attachment?: { pdfBase64: string; filename: string }, outlet: string = "Surat"): Promise<boolean> {
  const digits = toPhone.replace(/\D/g, "")
  const phone = digits.length === 10 ? "91" + digits : digits
  if (!/^[1-9]\d{9,14}$/.test(phone)) return Promise.resolve(false)
  return runWorker("send", whatsappOutlet(outlet), { phone, text, ...attachment })
}
export async function sendInvoicePdf(phone: string, invoiceNumber: string, pdf: Buffer, outlet: string) {
  const number = invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "-") || "invoice"
  return sendFromHostinger(phone, `Your booking invoice ${invoiceNumber} is attached.`, {
    pdfBase64: pdf.toString("base64"), filename: `${number}.pdf`,
  }, outlet)
}
