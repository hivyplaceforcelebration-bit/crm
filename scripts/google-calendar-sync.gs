const calendarId = 'friendsfactorycafe@gmail.com'
const timeZone = 'Asia/Kolkata'
const bookingTag = 'cafe-crm-booking'

function syncCrmBookings() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return false
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('CALENDAR_SYNC_SECRET')
    if (!secret) throw new Error('Calendar sync secret is missing')
    const response = UrlFetchApp.fetch('https://crm.hivy.co.in/api/cron/calendar-bookings', {
      headers: { Authorization: 'Bearer ' + secret },
      followRedirects: false
    })
    const { bookings } = JSON.parse(response.getContentText())
    if (!Array.isArray(bookings)) throw new Error('Invalid CRM response')

    const calendar = CalendarApp.getCalendarById(calendarId)
    if (!calendar) throw new Error('FFC calendar is unavailable')
    const today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd')
    const dayStart = new Date(today + 'T00:00:00+05:30')
    const dates = bookings.map(booking => booking.booking_date)
    const props = PropertiesService.getScriptProperties()
    const horizon = [today, props.getProperty('SYNC_HORIZON') || today, ...dates].sort().pop()
    const until = new Date(new Date(horizon + 'T00:00:00+05:30').getTime() + 2 * 86400000)
    props.setProperty('SYNC_HORIZON', horizon)

    const planned = bookings.map(booking => {
      const [start, end] = booking.time_slot.split(/\s*[-–—]\s*/)
      const startTime = bookingTime(booking.booking_date, start)
      let endTime = end ? bookingTime(booking.booking_date, end) : new Date(+startTime + 3 * 3600000)
      if (+endTime <= +startTime) endTime = new Date(+endTime + 86400000)
      return { booking, startTime, endTime }
    })

    const existing = new Map()
    for (const event of calendar.getEvents(dayStart, until)) {
      const bookingId = event.getTag(bookingTag)
      if (bookingId) existing.set(bookingId, event)
    }

    for (const { booking, startTime, endTime } of planned) {
      const title = `BOOKING CONFIRMED · ${booking.booking_number} · ${booking.outlet}`
      let event = existing.get(booking.id)
      if (event) {
        if (event.getTitle() !== title) event.setTitle(title)
        if (+event.getStartTime() !== +startTime || +event.getEndTime() !== +endTime) {
          event.setTime(startTime, endTime)
        }
      } else {
        event = calendar.createEvent(title, startTime, endTime, { sendInvites: false })
        event.setTag(bookingTag, booking.id)
        event.setVisibility(CalendarApp.Visibility.PRIVATE)
      }
      if (typeof booking.description === "string" && event.getDescription() !== booking.description) {
        event.setVisibility(CalendarApp.Visibility.PRIVATE)
        event.setDescription(booking.description)
      }
      if (!event.getPopupReminders().includes(2880)) event.addPopupReminder(2880)
      existing.delete(booking.id)
    }
    for (const event of existing.values()) event.deleteEvent()
    console.log('Synced ' + bookings.length + ' upcoming bookings')
    publishGoogleEvents(calendar, dayStart, secret)
    return true
  } finally {
    lock.releaseLock()
  }
}

function bookingTime(date, time) {
  const match = time.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i)
  if (!match) throw new Error('Unrecognized booking time format')
  const [, hour, minute, period] = match
  const hours = period ? Number(hour) % 12 + (period.toUpperCase() === 'PM' ? 12 : 0) : Number(hour)
  return new Date(date + 'T' + String(hours).padStart(2, '0') + ':' + minute + ':00+05:30')
}

function installCalendarSync() {
  syncCrmBookings()
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'syncCrmBookings')) {
    ScriptApp.newTrigger('syncCrmBookings').timeBased().everyMinutes(15).create()
  }
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'syncGoogleChanges')) {
    ScriptApp.newTrigger('syncGoogleChanges').forUserCalendar(calendarId).onEventUpdated().create()
  }
}

function publishGoogleEvents(calendar, dayStart, secret) {
  const start = new Date(+dayStart - 30 * 86400000)
  const end = new Date(+dayStart + 90 * 86400000)
  const events = calendar.getEvents(start, end)
    .filter(event => !event.getTag(bookingTag))
    .map(event => {
      const startsAt = event.getStartTime().toISOString()
      const visibility = event.getVisibility()
      return {
        id: event.getId() + '|' + startsAt,
        title: visibility === CalendarApp.Visibility.PRIVATE || visibility === CalendarApp.Visibility.CONFIDENTIAL
          ? 'Busy' : event.getTitle().slice(0, 250) || 'Calendar event',
        start: startsAt,
        end: event.getEndTime().toISOString(),
        allDay: event.isAllDayEvent(),
      }
    })
  const response = UrlFetchApp.fetch('https://crm.hivy.co.in/api/cron/google-calendar-events', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(events),
    followRedirects: false,
    headers: { Authorization: 'Bearer ' + secret },
  })
  if (response.getResponseCode() !== 200) throw new Error('CRM did not accept Google calendar events')
  console.log('Published ' + events.length + ' Google calendar events')
}

function syncGoogleChanges() {
  const calendar = CalendarApp.getCalendarById(calendarId)
  const secret = PropertiesService.getScriptProperties().getProperty('CALENDAR_SYNC_SECRET')
  const today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd')
  publishGoogleEvents(calendar, new Date(today + 'T00:00:00+05:30'), secret)
}

function doPost(request) {
  const reply = ok => ContentService.createTextOutput(JSON.stringify({ ok })).setMimeType(ContentService.MimeType.JSON)
  let provided
  try {
    provided = JSON.parse(request.postData.contents).secret
  } catch {
    return reply(false)
  }
  const secret = PropertiesService.getScriptProperties().getProperty('CALENDAR_SYNC_SECRET')
  if (!secret || provided !== secret) return reply(false)
  return reply(syncCrmBookings())
}
