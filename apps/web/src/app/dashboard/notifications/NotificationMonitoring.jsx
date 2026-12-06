"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { ROLES } from "@/lib/roles";
import StaffNotificationHistory, { notificationDate } from "./StaffNotificationHistory";

const defaults = { dateRange: "all", channel: "all", status: "all", caseId: "all" };
const pageSizes = [10, 25, 50];
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });
const calendarRanges = { today: 1, "7days": 7, "30days": 30 };

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[\t\r\n]|^[\s\uFEFF]*[=+@\-\uFF1D\uFF0B\uFF0D\uFF20]/u.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportCsv(rows) {
  const values = [
    ["Recorded at (Asia/Manila)", "Channel", "Status", "Case reference", "Recipient role", "Masked current contact"],
    ...rows.map((row) => [notificationDate(row.created_at), row.channel, row.status,
      row.complaint?.reference_number, ROLES[row.recipientRole], row.maskedContact]),
  ];
  const blob = new Blob([values.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `notifications-${calendar.format(new Date())}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function NotificationMonitoring({ secretary = false }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(defaults);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const controller = new AbortController();
    const scope = secretary ? "secretary" : "admin";
    async function load() {
      const entries = new Map();
      let offset = 0;
      do {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const batch = await apiFetch(`/notifications/${scope}?offset=${offset}`, { signal });
        for (const row of batch.entries) entries.set(row.id, row);
        offset = batch.nextOffset;
      } while (offset !== null && !controller.signal.aborted);
      if (!controller.signal.aborted) setResult({ entries: [...entries.values()] });
    }
    load().catch(() => {
      if (!controller.signal.aborted) setResult({ error: "Could not load notifications." });
    });
    return () => controller.abort();
  }, [attempt, secretary]);

  const entries = result?.entries ?? [];
  const cases = [...new Map(entries.filter((row) => row.complaint_id && row.complaint?.reference_number)
    .map((row) => [row.complaint_id, row.complaint.reference_number]))];
  const days = calendarRanges[filters.dateRange];
  const today = calendar.format(new Date());
  const cutoff = days ? calendar.format(new Date(Date.now() - (days - 1) * 86400000)) : null;
  const term = query.trim().toLowerCase();
  const filtered = entries.filter((row) => {
    const date = new Date(row.created_at);
    const day = cutoff && row.created_at && Number.isFinite(date.getTime()) ? calendar.format(date) : null;
    return (!cutoff || (day && day >= cutoff && day <= today))
      && (filters.channel === "all" || row.channel === filters.channel)
      && (filters.status === "all" || row.status === filters.status)
      && (filters.caseId === "all" || row.complaint_id === filters.caseId)
      && (!term || [row.message, row.status, row.channel, row.complaint?.reference_number, ROLES[row.recipientRole]]
        .some((value) => value?.toLowerCase().includes(term)));
  });
  const counts = { total: filtered.length, delivered: 0, sent: 0, pending: 0, failed: 0, unverified: 0 };
  for (const row of filtered) {
    const key = row.status.toLowerCase();
    if (Object.hasOwn(counts, key)) counts[key]++;
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageEnd = Math.min(start + pageSize, filtered.length);

  const channels = secretary ? [...new Set(entries.map((row) => row.channel).filter(Boolean))].sort() : ["SMS"];
  const sentPct = counts.total ? Math.round(counts.sent * 100 / counts.total) : 0;

  return <StaffNotificationHistory
    admin={!secretary}
    canOpenCases={secretary}
    query={query}
    onQueryChange={(value) => { setQuery(value); setPage(1); }}
    filters={filters}
    setFilters={(value) => { setFilters(value); setPage(1); }}
    channels={channels}
    cases={cases}
    counts={{ ...counts, sentPct }}
    totalRecords={entries.length}
    loading={!result}
    error={result?.error}
    onRetry={() => { setResult(null); setAttempt((value) => value + 1); }}
    rows={filtered.slice(start, pageEnd)}
    filteredCount={filtered.length}
    pageStart={filtered.length ? start + 1 : 0}
    pageEnd={pageEnd}
    currentPage={currentPage}
    totalPages={totalPages}
    pageSize={pageSize}
    pageSizeOptions={pageSizes}
    onPageSizeChange={(value) => { setPageSize(value); setPage(1); }}
    onPrevious={() => setPage((value) => value - 1)}
    onNext={() => setPage((value) => value + 1)}
    onReset={() => { setQuery(""); setFilters(defaults); setPage(1); }}
    onExport={() => exportCsv(filtered)}
  />;
}
