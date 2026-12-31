const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")
const vm = require("node:vm")

// Run the real CRM entry points with in-memory storage and no network.
function load(file, mocks = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, {
    exports, process: { env: { CALENDAR_SYNC_SECRET: "test" } }, console, URL, Request, Response,
    require(id) {
      if (id in mocks) return mocks[id]
      if (id.startsWith("@/") || id.startsWith(".")) {
        return load((id.startsWith("@/") ? id.slice(2) : path.join(path.dirname(file), id)) + ".ts", mocks)
      }
      return require(id)
    },
  }, { filename: file })
  return exports
}

const { preferenceLines, preferencesFrom } = load("lib/reservation-fields.ts")
const { confirmation, customerConfirmation, OUTLET_INFO, calendarTemplate } = load("lib/booking-confirmation.ts")
const { foodOptions } = load("lib/booking-form-options.ts")
const { getWebsiteBookingSlots } = load("lib/booking-periods.ts")
const fixture = {
  booking_number: "TEST-001", id: "fixture", customer_name: "Demo Guest", customer_phone: "9000000000",
  booking_date: "2030-12-21", time_slot: "7:00 PM - 10:00 PM", experience_type: "birthday",
  package_name: "Demo Setup", total_amount: 5700, num_people: 2, notes: "Internal only",
}

function verify(message, outlet, food) {
  for (const detail of ["BOOKING CONFIRMED", OUTLET_INFO[outlet].name, "Demo Guest", "Demo Partner", "9000000000",
    "Sample City", "21 December 2030", "7:00 PM", "Birthday", "Demo Setup", food, "TEST-001", "5,700", "Chocolate"]) {
    assert.ok(message.includes(detail), detail + " missing from " + message)
  }
  assert.doesNotMatch(message, /Internal only|undefined|null|\{\w+\}|^\p{Extended_Pictographic}.*:/mu)
}

async function exercise(outlet, food, legacy = false, failCustomer = false, leadFlow = false) {
  const sent = []
  let busy = false
  const teamPhone = "918000000000"
  const recipients = [teamPhone, "8000000000", fixture.customer_phone, "9000000001", "9000000002"].map((phone, index) =>
    ({ phone, outlet, staff: { is_active: index !== 3, outlet, phone: index === 4 ? "9000000003" : phone } }))
  const other = outlet === "Surat" ? "Vadodara" : "Surat"
  recipients.push({phone:"9000000004", outlet:other, staff:{is_active:true, outlet:other, phone:"9000000004"}})
  const sql = fs.readFileSync("supabase/migrations/012_booking_message_templates.sql", "utf8")
  const templates = Object.fromEntries([...sql.matchAll(/'(Booking Confirmation - \w+)',\s*'([\s\S]*?)',\s*'transactional'/g)].map(m => [m[1], m[2].replaceAll("''", "'")]))
  if (legacy) assert.equal(Object.keys(templates).length, 2)
  let lead
  let booking
  let template
  const db = {
    auth: { getUser: async () => ({ data: { user: {} } }) },
    from(table) {
      const conditions = []
      const q = {
        select() { return q }, eq(key, val) { if (key === "name") template = val; conditions.push([key,val]); return q },
        in() { return q }, gte() { return q }, order() { return q }, upsert() { return q },
        update() {return q}, is(key){conditions.push([key,null]);return q},
        insert(row) {
          if (table === "leads") {
            lead = {...row, id:"sample-lead"}
            return q
          }
          assert.equal(table,"bookings"); booking = { ...row, id: fixture.id, booking_number: fixture.booking_number, notes: "Internal only" }; return q },
        single() { return {data:table === "leads" ? lead : table === "customers" ? null : booking} },
        maybeSingle() {
          if (table === "leads") return {data:lead && conditions.every(([key,val]) => lead[key] === val) ? lead : null}
          return {data:table === "packages" ? {name:fixture.package_name,base_price:5700,max_people:6} :
          table === "message_templates" && legacy ? {body:templates[template]} : null} },
        limit() { return table === "leads" ? q : {data:[booking]} },
        data: recipients,
      }
      return q
    },
  }
  const jobs = []
  const mocks = {
    "@supabase/supabase-js": { createClient: () => db },
    "server-only": {},
    "next/server": { after: fn => jobs.push(fn), NextResponse: Response },
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/admin": { createAdminClient: () => db },
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/trigger-google-calendar": { triggerGoogleCalendarSync: async () => {} },
    "@/lib/booking-invoice": { deliverBookingInvoice: async () => true },
    "@/lib/whatsapp-hostinger": {
      hostingerWhatsAppAvailable: () => true,
      async sendFromHostinger(phone, text, file, city) {
        assert.equal(busy, false)
        busy = true
        await Promise.resolve()
        sent.push({ phone, text, city })
        busy = false
        if (failCustomer && phone === fixture.customer_phone) throw new Error("Simulated unavailable customer")
        return true
      },
    },
  }
  const route = load("app/api/bookings/route.ts", mocks)
  const form = {
    name:fixture.customer_name, partner:"Demo Partner", city:"Sample City", food, phone:fixture.customer_phone,
    cake:"Chocolate", customerNote:"Bringing a child", guests:2, date:fixture.booking_date, moment:"birthday", outlet,
    packageId:"12345678-1234-4123-8123-123456789123", slot:getWebsiteBookingSlots(outlet).find(slot => slot.label.startsWith("7:00 PM")).label,
  }
  if (leadFlow) {
    const api = load("app/api/leads/submit/route.ts",mocks)
    const origin = outlet === "Surat" ? "https://www.hivy.co.in" : "https://friendsfactorycafe.com"
    const submit = (changes = {}) => api.POST(new Request(origin + "/api/leads/submit", {
      method:"POST", headers:{origin}, body:JSON.stringify({
        name:form.name,phone:form.phone,partner:form.partner,city:form.city,food:form.food,
        preferred_date:form.date,preferred_time:form.slot,occasion_type:form.moment,package_name:fixture.package_name,outlet,...changes,
      }),
    }))
    const response = await submit()
    assert.equal(response.status,201,await response.text())
    assert.equal((await submit()).status,200)
    assert.equal((await submit({food:foodOptions[2]})).status,201)
    assert.ok(lead.notes.includes(foodOptions[2]))
    assert.equal((await submit()).status,201)
    assert.equal(lead.status,"new")
    assert.equal(jobs.length,0)
    assert.equal(lead.preferred_time,form.slot)
    assert.equal(lead.package_name,fixture.package_name)
    const actions = load("lib/actions/leads.ts",mocks)
    await actions.convertLeadToBooking(lead.id, {
      customer_name:lead.name,customer_phone:lead.phone,outlet:lead.outlet,booking_date:lead.preferred_date,
      time_slot:lead.preferred_time,experience_type:lead.occasion_type,package_name:lead.package_name,
      num_people:2,base_amount:5700,total_amount:5700,notes:"Internal only",
      special_request:preferenceLines({...preferencesFrom(lead.notes),cake:"Chocolate"}),
    })
  } else {
    const response = await route.POST({ json: async () => form })
    assert.equal(response.status,201,await response.text())
  }
  for (const job of jobs) await job()
  assert.deepEqual(sent.map(m => m.phone), [form.phone, OUTLET_INFO[outlet].teamPhone, teamPhone])
  for (const m of sent) {
    assert.equal(m.city, outlet)
    if (m.phone === form.phone) {
      assert.match(m.text, /^Hi Demo Guest,\n\nYour celebration booking at /)
      assert.ok(m.text.includes(OUTLET_INFO[outlet].name + ", " + outlet + " is CONFIRMED!"))
      if (!leadFlow) assert.ok(m.text.includes("Note: Bringing a child"))
      for (const detail of ["Date: 21 December 2030", "Client Name: Demo Guest and Demo Partner",
        "Package: ₹5,700 (Demo Setup)", "Time: 7:00 PM - 10:00 PM", "Cake: Chocolate", "Occasion: Birthday",
        "Food: " + food, "Phone: 9000000000", "Reminder: Please call us 15 minutes before"]) assert.ok(m.text.includes(detail), detail)
      assert.doesNotMatch(m.text, /Internal only|Customer City:|Guests:|Amount paid:|Booking reference:|TEST-001|\{\w+\}/)
    } else verify(m.text, outlet, food)
  }
  assert.equal(booking.num_people,2)
  const api = load("app/api/cron/calendar-bookings/route.ts", mocks)
  const get = token => api.GET(new Request("http://localhost/", {headers:{authorization:"Bearer " + token}}))
  assert.equal((await get("bad")).status,401)
  const {bookings} = await (await get("test")).json()
  assert.equal(bookings[0].description, sent.find(m => m.phone === form.phone).text)
  assert.equal(bookings[0].customer_phone,undefined)
  // A repeat sync should update the same event, with no invitations.
  const events = []
  const props = {getProperty: key => key.includes("SECRET") ? "test" : "", setProperty() {}}
  const calendar = {
    getEvents: () => [...events],
    createEvent(title, start, end, options) {
      assert.equal(options.sendInvites,false)
      const event = {
        title, start, end, description:"",
        getTitle(){return this.title},getStartTime(){return start},getEndTime(){return end},
        setTag(key,id){this.id=id},getTag(){return this.id},
        setVisibility(value){this.visibility=value},getDescription(){return this.description},
        setDescription(value){this.description=value},getPopupReminders(){return [2880]},
      }
      events.push(event)
      return event
    },
  }
  const script = fs.readFileSync("scripts/google-calendar-sync.gs","utf8")
  vm.runInNewContext(script + "\nsyncCrmBookings();syncCrmBookings()", {
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>props},Utilities:{formatDate:()=>"2030-12-01"},
    CalendarApp:{getCalendarById:()=>calendar,Visibility:{PRIVATE:"private"}},
    UrlFetchApp:{fetch:()=>({getContentText:()=>JSON.stringify({bookings}),getResponseCode:()=>200})},
    console:{log(){}},
  })
  assert.equal(events.length,1)
  assert.equal(events[0].visibility,"private")
  assert.match(events[0].title,/BOOKING CONFIRMED/)
  assert.equal(events[0].description,bookings[0].description)
  assert.equal(events[0].description,sent.find(m => m.phone === form.phone).text)
  assert.equal(events[0].start.toISOString(),"2030-12-21T13:30:00.000Z")
  return {sent,bookings,events}
}

for (const outlet of Object.keys(OUTLET_INFO)) {
  test(outlet + " website enquiry to paid booking", () => exercise(outlet,foodOptions[0],true,false,true))
  test(outlet + " paid booking and calendar", () => exercise(outlet,foodOptions[1]))
  test(outlet + " saved templates, staff after failed customer", () => exercise(outlet,foodOptions[2],true,true))
}

test("website lead fields survive conversion without forwarding private notes", () => {
  const {leadInput} = load("lib/contact-validation.ts")
  for (const food of foodOptions) {
    const fields = leadInput.parse({ name:"Demo Guest", phone:"9000000000", partner:"Demo Partner", city:"Sample City", food })
    const stored = preferenceLines(fields,true) + "\nCake: Chocolate\nInternal only"
    const booking = {...fixture,outlet:"Surat",special_request:preferenceLines(preferencesFrom(stored))}
    verify(confirmation(booking,calendarTemplate),booking.outlet,food)
  }
  assert.doesNotMatch(confirmation({...fixture,outlet:"Vadodara"},calendarTemplate), /Food Preference:|Partner Name:|Cake:/)
})


test("compact confirmation includes only explicit customer note and never internal notes", () => {
  const text = customerConfirmation({...fixture, outlet:"Surat", special_request:"Partner: Demo Partner\nFood preference: Regular\nCustomer note: Bringing a child\nInternal only"})
  assert.match(text, /Note: Bringing a child/)
  assert.doesNotMatch(text, /Internal only|Booking reference:|Customer City:|Guests:|Amount paid:/)
  assert.match(text, /Cake: Not specified/)
})

test("connection test is manager-only and targets only the outlet's paired number", async () => {
  const sent = []
  let role = { role: "manager", outlet_access: "Surat", is_active: true }
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: "manager" } } }) },
    from() { return { select() { return this }, eq() { return this }, maybeSingle() { return {data: role} } } },
  }
  const { testWhatsAppConnection } = load("lib/actions/whatsapp.ts", {
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/whatsapp-hostinger": {
      whatsappOutlet(city) { if (!["Surat", "Vadodara"].includes(city)) throw Error("invalid outlet"); return city },
      hostingerWhatsAppAvailable: () => true,
      hostingerSession: () => ({ status: "PAIRED", phoneNumber: "919000000000" }),
    },
    "@/lib/whatsapp-messages": { async sendWhatsAppText(phone, text, outlet) { sent.push({ phone, text, outlet }); return true } },
  })
  assert.equal((await testWhatsAppConnection("Vadodara")).ok, false)
  assert.equal((await testWhatsAppConnection("Surat")).ok, true)
  role = { ...role, role: "staff" }
  assert.equal((await testWhatsAppConnection("Surat")).ok, false)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].phone, "919000000000")
  assert.equal(sent[0].outlet, "Surat")
  assert.match(sent[0].text, /^CRM CONNECTION TEST — NO BOOKING CREATED/)
})
