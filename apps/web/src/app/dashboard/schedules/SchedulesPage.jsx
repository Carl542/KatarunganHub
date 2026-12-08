"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";
import UserPicker from "@/components/UserPicker";
import Icon from "@/components/Icon";
import { canAccessDashboardRoute } from "@/lib/dashboardPermissions";
import { punongFacilitators } from "@/lib/punongScheduling";
import { PUNONG_CASES_API } from "@/lib/secretaryCaseSummary";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import styles from "./SchedulesPage.module.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const VIEWS = ["Month", "Week", "List"];
const STAFF_ROLES = ["punong", "secretary", "lupon"];
const HEARING_COLORS = {
  Summons: "blue",
  "Punong Barangay mediation": "blue",
  "Pangkat conciliation": "gold",
  "Pangkat Hearing": "purple",
  "Follow-up conference": "teal",
};
const DAY = 86400000;
const MANILA_OFFSET = 8 * 60 * 60 * 1000;
const manilaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });
const manilaDateTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short",
});
const manilaTime = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", timeStyle: "short" });
const dateLabel = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", dateStyle: "full" });
const monthLabel = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", day: "numeric" });

function calendarDay(value) {
  if (value == null) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? Date.parse(manilaDate.format(date)) : null;
}

function getWeekStart(day) {
  return day - new Date(day).getUTCDay() * DAY;
}

function getMonthStart(day, delta = 0) {
  const date = new Date(day);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1);
}

function sessionLabel(record) {
  return record.type || "Type not recorded";
}

function Session({ record }) {
  const reference = record.complaint?.reference_number;
  const title = record.complaint?.title;
  return <article className={styles.session}>
    <div className={styles.sessionHeader}>
      <span className={styles.type} data-tone={HEARING_COLORS[record.type]}>
        <time dateTime={record.scheduled_at}>{manilaTime.format(new Date(record.scheduled_at))}</time>
        {" \u00b7 "}{sessionLabel(record)}
      </span>
      <span className={styles.status} data-status={record.status}>{record.status || "Status not recorded"}</span>
    </div>
    {record.complaint_id && (reference || title) && <Link href={`/dashboard/cases/${record.complaint_id}`}>
      {reference || title}
    </Link>}
    {reference && title && <p>{title}</p>}
    <p><Icon name="map-pin" />{record.venue || "Venue not recorded"}</p>
    <p><Icon name="user" />{record.facilitator?.full_name || "Facilitator not recorded"}</p>
  </article>;
}

function HearingList({ records, canViewCase, filtered }) {
  return <section aria-labelledby="scheduled-hearings-heading">
    <header className={styles.hearingListHeader}>
      <h2 id="scheduled-hearings-heading">Scheduled Hearings</h2>
      <span aria-live="polite" className={styles.hearingCount}>{records.length} {records.length === 1 ? "record" : "records"}</span>
    </header>
    {records.length ? <table className={styles.hearingTable} aria-labelledby="scheduled-hearings-heading">
      <thead><tr>
        <th scope="col">Date &amp; Time<small>Asia/Manila</small></th>
        <th scope="col">Case Reference</th>
        <th scope="col">Hearing Type</th>
        <th scope="col">Venue</th>
        <th scope="col">Facilitator</th>
        <th scope="col">Status</th>
        <th scope="col">Actions</th>
      </tr></thead>
      <tbody>{records.map((record) => {
        const reference = record.complaint?.reference_number;
        const href = canViewCase && record.complaint_id ? `/dashboard/cases/${record.complaint_id}` : null;
        return <tr key={record.id}>
          <td><time dateTime={record.scheduled_at}>{manilaDateTime.format(new Date(record.scheduled_at))}</time></td>
          <td>{reference && href ? <Link href={href}>{reference}</Link> : reference || "Not recorded"}</td>
          <td>{sessionLabel(record)}</td>
          <td>{record.venue || "Not recorded"}</td>
          <td>{record.facilitator?.full_name || "Not recorded"}</td>
          <td><span className={styles.status} data-status={record.status}>{record.status || "Not recorded"}</span></td>
          <td>{href && <Link href={href} aria-label={reference ? `View case ${reference}` : "View case"}>View case</Link>}</td>
        </tr>;
      })}</tbody>
    </table> : <div className={`${styles.empty} ${styles.hearingListEmpty}`}>
      <Icon name="calendar" />
      <p>{filtered ? "No hearings match the selected filters this month." : "No hearings scheduled for this month."}</p>
    </div>}
  </section>;
}

function scheduleDate(value) {
  return new Date(value ? value + "+08:00" : NaN);
}

function nextManilaMinute(now) {
  return new Date((Math.floor(now / 60000) + 1) * 60000 + MANILA_OFFSET).toISOString().slice(0, 16);
}

const emptyForm = { caseId: "", type: "", scheduledAt: "", venue: "Barangay Hall", facilitatorId: "" };

export default function SchedulesPage() {
  const profile = useCurrentProfile();
  return profile?.role === "punong" ? <PunongSchedules profile={profile} /> : <ScheduleCalendar profile={profile} />;
}

function PunongSchedules({ profile }) {
  const openNew = useSearchParams().get("new") === "1";
  return <ScheduleCalendar key={String(openNew)} profile={profile} openNew={openNew} />;
}

function ScheduleCalendar({ profile, openNew = false }) {
  const secretary = profile?.role === "secretary";
  const punong = profile?.role === "punong";
  const luponMember = profile?.role === "lupon";
  const separateViewControls = punong || luponMember;
  const canSchedule = STAFF_ROLES.includes(profile?.role) && profile?.role !== "lupon";
  const today = calendarDay(Date.now());
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState("Month");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [schedules, setSchedules] = useState([]);
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingCases, setLoadingCases] = useState(true);
  const [error, setError] = useState("");
  const [caseError, setCaseError] = useState("");
  const [scheduleOptions, setScheduleOptions] = useState(null);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [showForm, setShowForm] = useState(openNew && profile?.role === "punong" && canSchedule);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const newScheduleButton = useRef(null);
  const [now, setNow] = useState(() => Date.now());

  const options = cases.filter((record) => record.status !== "Closed" && (!secretary || record.scheduleTypes?.length));
  const selectedCase = options.find(({ id }) => id === form.caseId);
  const selectedId = selectedCase?.id;
  const caseOptions = scheduleOptions?.id === selectedId ? scheduleOptions?.workflow : null;
  const allowedTypes = (punong ? caseOptions?.scheduleTypes : selectedCase?.scheduleTypes) || [];
  const hearingType = allowedTypes.includes(form.type) ? form.type : allowedTypes[0] || "";
  const facilitators = punongFacilitators(selectedCase?.type, hearingType, caseOptions?.facilitators);

  const date = scheduleDate(form.scheduledAt);
  const futureDate = date.getTime() > now;
  const validVenue = form.venue.trim().length > 0 && form.venue.trim().length <= 180 && !/[\x00-\x1f]/.test(form.venue);
  const validFacilitator = !punong || !form.facilitatorId || facilitators.some(({ id }) => id === form.facilitatorId);
  const ready = Boolean(canSchedule && !loadingCases && !caseError && hearingType && futureDate && validVenue && validFacilitator);

  function loadSchedules() {
    setLoading(true);
    setError("");
    apiFetch("/schedules").then(setSchedules)
      .catch(() => setError("Could not load schedules.")).finally(() => setLoading(false));
  }

  function loadCases() {
    setLoadingCases(true);
    setCaseError("");
    apiFetch(punong ? `${PUNONG_CASES_API}?scheduleOptions=true` : "/complaints?scheduleOptions=true").then(setCases)
      .catch(() => setCaseError("Could not load cases eligible for scheduling.")).finally(() => setLoadingCases(false));
  }

  useEffect(() => {
    loadSchedules();
    if (canSchedule) loadCases();
  }, [canSchedule, punong]);

  useEffect(() => {
    if (!punong || !selectedId || !showForm) return;
    const controller = new AbortController();
    apiFetch(`/complaints/${selectedId}`, { signal: controller.signal })
      .then(({ punongWorkflow }) => {
        if (!controller.signal.aborted) {
          setScheduleOptions({ id: selectedId, workflow: punongWorkflow || { scheduleError: true } });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setScheduleOptions({ id: selectedId, workflow: { scheduleError: true } });
      });
    return () => controller.abort();
  }, [punong, selectedId, showForm, optionsAttempt]);

  useEffect(() => {
    if (!showForm) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showForm]);

  function openForm() {
    if (showForm) return;
    const currentTime = Date.now();
    const suggestedTime = `${new Date(selected).toISOString().slice(0, 10)}T09:00`;
    setNow(currentTime);
    setForm({ ...emptyForm, scheduledAt: scheduleDate(suggestedTime).getTime() > currentTime ? suggestedTime : "" });
    setFormError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    newScheduleButton.current?.focus();
  }

  async function save(event) {
    event.preventDefault();
    if (inFlight.current || !ready) return;
    if (date.getTime() <= Date.now()) {
      setNow(Date.now());
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setFormError("");
    try {
      const { caseId, scheduledAt, ...fields } = form;
      await apiFetch(`/complaints/${caseId}/schedules`, {
        method: "POST", body: JSON.stringify({ ...fields, type: hearingType, scheduledAt: date.toISOString() }),
      });
      setSelected(calendarDay(date));
      if (typeFilter && typeFilter !== hearingType) setTypeFilter("");
      if (statusFilter && statusFilter !== "Scheduled") setStatusFilter("");
      closeForm();
      if (punong) setSuccess("Hearing schedule saved.");
      loadSchedules();
      loadCases();
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  const start = getMonthStart(selected);
  const next = getMonthStart(selected, 1);
  const week = getWeekStart(selected);
  const first = view === "Week" ? week : getWeekStart(start);
  const last = view === "Week" ? first + 7 * DAY : getWeekStart(next + 6 * DAY);
  const days = Array.from({ length: (last - first) / DAY }, (_, index) => first + index * DAY);
  const entries = schedules.map((record) => ({ record, day: calendarDay(record.scheduled_at) }))
    .filter(({ day }) => day !== null);
  const matching = entries.filter(({ record }) =>
    (!typeFilter || record.type === typeFilter) && (!statusFilter || record.status === statusFilter));
  const visible = new Map();
  for (const { record, day } of matching) {
    if (!visible.has(day)) visible.set(day, []);
    visible.get(day).push(record);
  }
  const dayRecords = visible.get(selected) || [];
  const types = [...new Set(schedules.map(({ type }) => type).filter(Boolean))].sort();
  const statuses = [...new Set(schedules.map(({ status }) => status).filter(Boolean))].sort();
  const monthRecords = view === "List" ? [...visible.entries()]
    .filter(([day]) => start <= day && day < next)
    .flatMap(([, records]) => records)
    .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at)) : [];
  const currentWeek = getWeekStart(today);
  const metricEntries = separateViewControls ? matching : entries;
  const metrics = [
    ["Today", "calendar", metricEntries.filter(({ day }) => day === today).length],
    ["This Week", "calendar-days", metricEntries.filter(({ day }) => currentWeek <= day && day < currentWeek + 7 * DAY).length],
    [luponMember ? "Upcoming Hearings" : "Upcoming Scheduled", "clock", metricEntries.filter(({ record }) => record.status === "Scheduled" && Date.parse(record.scheduled_at) >= Date.now()).length],
    [luponMember ? "Completed in Selected Month" : "Completed in View Month", "check-circle", metricEntries.filter(({ record, day }) => record.status === "Completed" && start <= day && day < next).length],
  ];
  const period = view === "Week" ? `${shortDate.format(week)} \u2013 ${shortDate.format(week + 6 * DAY)}, ${new Date(week + 6 * DAY).getUTCFullYear()}` : monthLabel.format(start);

  const viewControls = <div className={styles.views} role="group" aria-label="Calendar view">
    {VIEWS.map((mode) => <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}>{mode}</button>)}
  </div>;

  return <div className={styles.page} data-lupon-schedules={luponMember || undefined} data-punong-schedules={punong || undefined}>
    <header className={styles.header}>
      <div>
        <h1>{luponMember ? "Hearing Schedules" : "Mediation & Hearing Schedule"}</h1>
        <p>{luponMember ? "View scheduled hearings for your assigned cases. Times in Asia/Manila."
          : "Review hearing schedules in Asia/Manila time."}</p>
      </div>
      {canSchedule && <button type="button" className="admin-button admin-button-primary" onClick={openForm}
        ref={newScheduleButton} aria-expanded={showForm} aria-controls={showForm ? "new-schedule-form" : undefined}
        aria-disabled={showForm || undefined}>
        <Icon name="plus" />New Schedule
      </button>}
    </header>

    <div className={styles.metrics}>
      {metrics.map(([label, icon, value], index) => <div key={label} className={`admin-panel ${styles.metric}`} data-tone={["blue", "blue", "gold", "green"][index]}>
        <span className={styles.metricIcon} aria-hidden="true"><Icon name={icon} /></span>
        <div><p>{label}</p><strong>{loading || error ? "\u2014" : value}</strong></div>
      </div>)}
    </div>

    {showForm && canSchedule && <form className={`admin-panel ${styles.form}`} id="new-schedule-form" onSubmit={save} aria-labelledby="new-schedule-heading" aria-describedby="schedule-eligibility">
      <h2 id="new-schedule-heading">New Schedule</h2>
      <p id="schedule-eligibility" className={styles.formHelp}>{secretary
        ? "Choose an eligible Lupon case. Hearing types depend on its current workflow stage."
        : "Choose an eligible case to load its available hearing types and facilitators."}</p>
      <div className={styles.formFields}>
        <label><span>Select Case <span className={styles.required} aria-hidden="true">*</span></span>
          <select required value={form.caseId} disabled={saving || loadingCases || Boolean(caseError)}
            onChange={(event) => {
              const caseId = event.target.value;
              const record = options.find(({ id }) => id === caseId);
              setScheduleOptions(null);
              setForm({ ...form, caseId, type: record?.scheduleTypes?.[0] || "", facilitatorId: "" });
            }}>
            <option value="">Select an eligible case</option>
            {options.map((record) => <option key={record.id} value={record.id}>{record.reference_number} {"\u2014"} {record.title}</option>)}
          </select>
        </label>
        <label><span>Hearing Type <span className={styles.required} aria-hidden="true">*</span></span>
          <select required value={hearingType} disabled={!allowedTypes.length || saving}
            onChange={(event) => setForm({ ...form, type: event.target.value, facilitatorId: "" })}>
            {!allowedTypes.length && <option value="">{!selectedCase ? "Select a case first" : "No hearing type selected"}</option>}
            {allowedTypes.map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label><span>Date &amp; Time (Asia/Manila) <span className={styles.required} aria-hidden="true">*</span></span>
          <input required type="datetime-local" value={form.scheduledAt} disabled={saving}
            min={nextManilaMinute(now)}
            aria-invalid={Boolean(form.scheduledAt && !futureDate)}
            aria-describedby={form.scheduledAt && !futureDate ? "schedule-time-error" : undefined}
            onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} />
          {form.scheduledAt && !futureDate && <span id="schedule-time-error" className="text-danger">Choose a future date and time.</span>}
        </label>
        <label><span>Venue <span className={styles.required} aria-hidden="true">*</span></span><input required maxLength={180} value={form.venue} disabled={saving} onChange={(event) => setForm({ ...form, venue: event.target.value })} /></label>
        <label>Facilitator (optional)
          {punong ? <select disabled={!hearingType || saving} value={form.facilitatorId}
            onChange={(event) => setForm({ ...form, facilitatorId: event.target.value })}>
            <option value="">Select facilitator</option>
            {facilitators.map(({ id, full_name }) => <option key={id} value={id}>{full_name}</option>)}
          </select> : <UserPicker roles={hearingType === "Punong Barangay mediation" ? ["punong"] : STAFF_ROLES}
            disabled={!allowedTypes.length || saving} value={form.facilitatorId} onChange={(id) => setForm({ ...form, facilitatorId: id })} placeholder="Select facilitator" />}
        </label>
      </div>
      {loadingCases && <p role="status">Loading eligible cases...</p>}
      {caseError && <div><p role="alert">{caseError}</p><button type="button" className="admin-button admin-button-secondary" onClick={loadCases}>Retry loading cases</button></div>}
      {!loadingCases && !caseError && !options.length && <p>No cases are currently eligible for scheduling.</p>}
      {punong && selectedCase && (!caseOptions ? <p role="status">Loading hearing options...</p>
        : caseOptions.scheduleError ? <div><p role="alert">Could not load hearing options.</p>
          <button type="button" className="admin-button admin-button-secondary" onClick={() => {
            setScheduleOptions(null);
            setOptionsAttempt((attempt) => attempt + 1);
          }}>Retry hearing options</button></div>
          : !allowedTypes.length && <p role="status">This case is no longer eligible for scheduling.</p>)}
      {formError && <p role="alert" className="text-danger">{formError}</p>}
      <div className={styles.formActions}>
        <button type="button" className="admin-button admin-button-secondary" onClick={closeForm} disabled={saving}>Cancel</button>
        <button type="submit" className="admin-button admin-button-primary" disabled={saving || !ready}>
          {saving ? "Saving..." : "Save Schedule"}
        </button>
      </div>
    </form>}
    {success && <p role="status" className="text-sm text-accent">{success}</p>}

    {loading ? <p role="status" className={`admin-panel ${styles.message}`}>Loading schedules...</p>
      : error ? <div className={`admin-panel ${styles.message}`}><p role="alert">{error}</p>
        <button type="button" className="admin-button admin-button-secondary" onClick={loadSchedules}>Retry</button>
      </div>
      : <div className={view === "List" ? styles.listLayout : styles.calendarLayout}>
        <section className={`admin-panel ${styles.calendar}`} aria-label="Schedule calendar">
          <header className={styles.toolbar}>
            <div className={styles.toolbarTop}>
              <div className={styles.navigation}>
              <button type="button" className="admin-button admin-button-secondary" onClick={() => setSelected(today)}>Today</button>
              {[-1, 1].map((delta) => <button key={delta} type="button" className="admin-button admin-button-secondary"
                aria-label={`${delta < 0 ? "Previous" : "Next"} ${view === "Week" ? "week" : "month"}`}
                onClick={() => setSelected(view === "Week" ? selected + delta * 7 * DAY : getMonthStart(selected, delta))}>
                <Icon name={delta < 0 ? "chevron-left" : "chevron-right"} />
              </button>)}
                <h2 aria-live="polite">{period}</h2>
              </div>
              {separateViewControls && viewControls}
            </div>
            <div className={styles.filters}>
              {!separateViewControls && viewControls}
              <label>Hearing Type<select aria-label="Hearing Type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                <option value="">All hearing types</option>{types.map((type) => <option key={type}>{type}</option>)}
              </select></label>
              <label>Status<select aria-label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}
              </select></label>
              {separateViewControls && <button type="button" className="admin-button admin-button-secondary"
                disabled={!typeFilter && !statusFilter} onClick={() => { setTypeFilter(""); setStatusFilter(""); }}>
                Reset Filters
              </button>}
            </div>
          </header>
          {separateViewControls && view !== "List" && !days.some((day) => visible.has(day)) && <p className={styles.calendarEmpty} role="status">
            {typeFilter || statusFilter ? "No hearings match these filters in the current view."
              : schedules.length || punong ? "No hearings scheduled in the current view." : "No hearings scheduled for your assigned cases."}
          </p>}
          {view === "List" ? <HearingList records={monthRecords}
            canViewCase={canAccessDashboardRoute(profile?.role, "/dashboard/cases/[id]")}
            filtered={Boolean(typeFilter || statusFilter)} /> : <>
            <div className={styles.weekdays} aria-hidden="true">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
            <div className={styles.days}>
              {days.map((day) => {
                const records = visible.get(day) || [];
                return <button type="button" key={day} className={styles.day} onClick={() => setSelected(day)}
                  aria-label={`${dateLabel.format(day)}, ${records.length} ${records.length === 1 ? "hearing" : "hearings"}`}
                  aria-pressed={day === selected} aria-current={day === today ? "date" : undefined}
                  data-outside={view === "Month" && (day < start || day >= next) ? "true" : undefined}>
                  <span className={styles.dayNumber}>{new Date(day).getUTCDate()}</span>
                  {records.slice(0, 2).map((record) => <span className={styles.chip} key={record.id}
                    data-tone={HEARING_COLORS[record.type]} title={sessionLabel(record)}>
                    {manilaTime.format(new Date(record.scheduled_at))} {sessionLabel(record)}
                  </span>)}
                  {records.length > 2 && <span className={styles.more}>+{records.length - 2} more</span>}
                </button>;
              })}
            </div>
          </>}
        </section>

        {view !== "List" && <section className={`admin-panel ${styles.selected}`} aria-label="Selected date">
          <header><h2>{dateLabel.format(selected)}</h2><p aria-live="polite">{dayRecords.length} {dayRecords.length === 1 ? "hearing" : "hearings"}</p></header>
          {dayRecords.length ? dayRecords.map((record) => <Session key={record.id} record={record} />)
            : <div className={styles.empty}><Icon name="calendar" /><p>No hearings {typeFilter || statusFilter ? "match these filters" : "scheduled"} for this date.</p></div>}
        </section>}
      </div>}
  </div>;
}
