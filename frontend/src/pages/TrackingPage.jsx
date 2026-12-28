import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import RouteMap from '../components/RouteMap.jsx'
import SiteNavbar from '../components/SiteNavbar.jsx'
import { authenticatedRequest, publicRequest, watchTrackingUpdates } from '../services/authApi.js'
import { useAuth } from '../hooks/useAuth.js'
import { useGuideLiveLocations } from '../hooks/useGuideLiveLocations.js'
import {
  estimateArrivals,
  guideLocationsNearAssignedRoute,
  mergeRouteStreets,
  nearestRouteCheckpointIndex,
  nearestRouteId,
  normalizeStreetName,
  ROUTE_STREET_MATCH_RADIUS_METERS,
} from '../utils/tracking.js'
import ModalDialog from '../components/ModalDialog.jsx'
import AppStartupLoader from '../components/AppStartupLoader.jsx'
import TrackingHero from '../components/TrackingHero.jsx'

const STATUSES = [
  ['ACTIVE', 'Active'],
  ['IDLE', 'Idle'],
  ['MAINTENANCE', 'Maintenance'],
  ['ROUTE_COMPLETED', 'Route Completed'],
  ['UNLOADING_LANDFILL', 'Unloading at Landfill'],
]

function normalizeRoute(route) {
  if (!route) return null
  return {
    ...route,
    streets: (route.checkpoints || []).map((checkpoint) => ({
      id: checkpoint.id,
      name: checkpoint.streetName,
      sequence: checkpoint.sequence,
      position: checkpoint.latitude !== null && checkpoint.longitude !== null
        ? [Number(checkpoint.latitude), Number(checkpoint.longitude)]
        : null,
    })),
  }
}

function normalizeTruck(truck, tickets) {
  const latestTicket = tickets.find((ticket) => ticket.truckId === truck.id)
  return {
    id: truck.id,
    displayId: truck.truckId,
    plate: truck.plateNumber,
    type: truck.vehicleType,
    crew: [truck.driverName, truck.crew].filter(Boolean).join(' · ') || 'Not recorded',
    admin: truck.admin?.fullName || 'Unassigned',
    adminId: truck.adminId,
    qr: truck.qrCodeValue,
    qrImage: truck.qrCode,
    currentStreet: truck.currentStreet,
    routeId: latestTicket?.routeId || '',
    status: truck.status,
  }
}

function normalizeTicket(ticket) {
  const route = normalizeRoute(ticket.route)
  const orderedCheckpoints = [...(ticket.checkpoints || [])].sort((a, b) => new Date(a.arrivedAt) - new Date(b.arrivedAt))
  const routeCheckpointIndexes = orderedCheckpoints
    .map((checkpoint) => route?.streets.findIndex((street) => street.id === checkpoint.routeCheckpointId) ?? -1)
    .filter((index) => index >= 0)
  const current = routeCheckpointIndexes.length ? Math.max(...routeCheckpointIndexes) : orderedCheckpoints.length - 1
  const gpsCurrentIndex = ticket.status === 'ACTIVE'
    ? nearestRouteCheckpointIndex(route?.streets, [
      ticket.latitude === null ? null : Number(ticket.latitude),
      ticket.longitude === null ? null : Number(ticket.longitude),
    ])
    : -1
  const arrivals = route?.streets.map((street) =>
    orderedCheckpoints.find((checkpoint) => checkpoint.routeCheckpointId === street.id)?.arrivedAt || null,
  ) || []
  return {
    id: ticket.id,
    no: ticket.tripNo,
    truckId: ticket.truck.id,
    truckCode: ticket.truck.truckId,
    plate: ticket.truck.plateNumber,
    admin: ticket.truck.admin?.fullName || 'Unassigned',
    routeId: route?.id || '',
    route,
    truckDetails: {
      id: ticket.truck.id,
      displayId: ticket.truck.truckId,
      plate: ticket.truck.plateNumber,
      status: ticket.truck.status,
      currentStreet: ticket.truck.currentStreet,
      adminId: ticket.truck.admin?.id || '',
    },
    date: new Date(ticket.startedAt).toLocaleDateString('en-CA'),
    routeStart: ticket.startedAt,
    arrivals,
    checkpoints: orderedCheckpoints.map((checkpoint) => ({
      routeCheckpointId: checkpoint.routeCheckpointId,
      streetName: checkpoint.streetName,
      arrivedAt: checkpoint.arrivedAt,
      completed: checkpoint.completed,
      completedAt: checkpoint.completedAt,
    })),
    current,
    gpsCurrentIndex,
    routeEnd: ticket.status === 'COMPLETED' ? ticket.completedAt : null,
    cancelledAt: ticket.status === 'CANCELLED' ? ticket.completedAt : null,
    latitude: ticket.latitude === null ? null : Number(ticket.latitude),
    longitude: ticket.longitude === null ? null : Number(ticket.longitude),
    locationUpdatedAt: ticket.locationUpdatedAt,
    estimatedArrivalAt: ticket.estimatedArrivalAt,
    guide: ticket.guide || null,
    guideAssigned: ticket.guideAssigned ?? Boolean(ticket.guide),
    total: route?.streets.length || 0,
    status: ticket.status,
  }
}

/* ----------------------------- helpers ----------------------------- */

const fmtTime = (value) => (value ? new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—')
const fmtDate = (value) => new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

// Derives arrival status and progress from a Trip Ticket.
function tripState(ticket) {
  if (!ticket) return { arrival: 'Not dispatched', done: 0, current: -1 }
  if (ticket.status === 'CANCELLED') return { arrival: 'Cancelled', done: Math.max(ticket.current, 0), current: -1 }
  if (ticket.routeEnd) return { arrival: 'Completed', done: ticket.total, current: -1 }
  const current = ticket.gpsCurrentIndex >= 0 ? ticket.gpsCurrentIndex : ticket.current
  if (current >= 0) return { arrival: 'Arrived', done: Math.max(ticket.current, 0), current }
  return { arrival: ticket.routeStart ? 'En Route' : 'Not dispatched', done: 0, current: -1 }
}

function minutesBetween(ticket) {
  if (!ticket.routeStart) return null
  const endedAt = ticket.routeEnd || ticket.cancelledAt
  const end = endedAt ? new Date(endedAt) : new Date()
  return Math.max(0, Math.round((end - new Date(ticket.routeStart)) / 60000))
}

function stopsFor(truck, ticket, route, currentOverride = null) {
  const { done, current } = tripState(ticket)
  const currentIndex = currentOverride ?? current
  return (route?.streets || []).map((street, i) => ({
    ...street,
    state: i === currentIndex ? 'current' : i < done ? 'done' : 'pending',
    arrivedAt: ticket?.arrivals[i] || null,
  }))
}

function formatDateTime(value) {
  return value
    ? new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : 'Not recorded'
}

function formatRemaining(value) {
  if (!value) return null
  const minutes = Math.max(0, Math.round((new Date(value).getTime() - Date.now()) / 60000))
  if (minutes < 60) return `about ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return remainder ? `about ${hours} hr ${remainder} min` : `about ${hours} hr`
}

function reportRows(tickets, trucks) {
  return tickets.map((ticket) => {
    const truck = trucks.find((t) => t.id === ticket.truckId)
    const { done } = tripState(ticket)
    const mins = minutesBetween(ticket)
    return [
      ticket.no, ticket.date, ticket.truckCode, truck?.plate ?? ticket.plate, ticket.admin, ticket.route?.name ?? '', ticket.status.replaceAll('_', ' '),
      fmtTime(ticket.routeStart), fmtTime(ticket.routeEnd || ticket.cancelledAt), `${done} of ${ticket.total}`, mins === null ? '' : mins,
    ]
  })
}
const REPORT_HEAD = ['Ticket', 'Date', 'Truck', 'Plate', 'Admin', 'Route', 'Status', 'Route start', 'Route end / cancel', 'Streets covered', 'Turnaround (min)']

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function download(filename, mime, content) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function exportReport(format, rows) {
  const stamp = new Date().toLocaleDateString('en-CA')
  if (format === 'CSV') {
    const csv = [REPORT_HEAD, ...rows].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')
    download(`fleet-tracking-${stamp}.csv`, 'text/csv;charset=utf-8', csv)
    return
  }
  const table = `<table border="1" cellspacing="0" cellpadding="6"><thead><tr>${REPORT_HEAD.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  if (format === 'Excel') {
    // Excel opens an HTML table saved as .xls. API/production: generate a real .xlsx server-side or with SheetJS.
    download(`fleet-tracking-${stamp}.xls`, 'application/vnd.ms-excel', `<html><head><meta charset="utf-8"></head><body>${table}</body></html>`)
    return
  }
  // PDF: opens the browser print dialog (choose "Save as PDF").
  const win = window.open('', '_blank')
  if (!win) return
  win.document.write(`<html><head><title>Fleet tracking report</title><style>body{font:0.8125rem system-ui;padding:1.5em}th{background:#e0f1e6}</style></head><body><h2>Fleet tracking report · ${esc(stamp)}</h2>${table}</body></html>`)
  win.document.close()
  win.print()
}

/* ------------------------------ styles ------------------------------ */

const TRACKING_STYLES = `
.tracking-app {
  --t2-green: #0f5a3c; --t2-soft: #e0f1e6; --t2-track: #d3e2d9; --t2-ink: #10281c;
  --t2-muted: #4f6157; --t2-line: #dce8e0; --t2-bg: #eff5f1; --t2-card: #fff;
  --t2-amber: #6b4a00; --t2-amber-bg: #fdf0cc; --t2-red: #8a1c1c; --t2-red-bg: #fbe0e0;
}
.t2-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 20px; }
.t2-tabs, .t2-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.t2-route-tracking { display: grid; gap: 18px; }
.t2-route-picker-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; }
.t2-route-picker-heading h2, .t2-route-picker-heading h3 { margin: 0; color: var(--t2-ink); }
.t2-route-picker-heading .t2-sub { margin-top: 5px; }
.t2-route-dropdown { position: relative; width: min(100%, 520px); }
.t2-route-dropdown > summary { display: flex; min-height: 44px; align-items: center; justify-content: space-between; gap: 12px; padding: 0 0.875em; border: 1px solid var(--t2-line); border-radius: 10px; background: var(--t2-card); color: var(--t2-ink); font-size: 0.875rem; font-weight: 600; cursor: pointer; list-style: none; }
.t2-route-dropdown > summary::-webkit-details-marker { display: none; }
.t2-route-dropdown > summary::after { width: 8px; height: 8px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; content: ''; transform: rotate(45deg) translateY(-2px); transition: transform .15s ease; }
.t2-route-dropdown[open] > summary::after { transform: rotate(225deg) translate(-2px, -1px); }
.t2-route-dropdown > summary:focus-visible { outline: 3px solid #1f9d63; outline-offset: 2px; }
.t2-route-dropdown-menu { position: absolute; z-index: 1001; top: calc(100% + 6px); left: 0; width: 100%; max-height: 330px; overflow-y: auto; padding: 10px; border: 1px solid var(--t2-line); border-radius: 12px; background: var(--t2-card); box-shadow: 0 10px 24px rgba(15, 90, 60, .18); box-sizing: border-box; }
.t2-route-dropdown-actions { display: flex; justify-content: flex-end; gap: 16px; padding: 2px 6px 9px; }
.t2-route-options { display: grid; gap: 8px; }
.t2-route-option { display: flex; align-items: flex-start; gap: 10px; padding: 0.75em; border: 1px solid var(--t2-line); border-radius: 12px; background: var(--t2-bg); cursor: pointer; }
.t2-route-option input { width: 18px; height: 18px; flex: none; margin: 1px 0 0; accent-color: var(--t2-green); }
.t2-route-option span { display: grid; gap: 4px; }
.t2-route-option strong { font-size: 0.8125rem; }
.t2-route-option small { color: var(--t2-muted); font-size: 0.6875rem; }
.t2-live-map-card { gap: 14px; scroll-margin-top: 24px; }
.rv { display: grid; gap: 20px; }
.rv-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
.rv .t2-card h2 { font-size: 1.375rem; }
.rv-toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; padding: 14px; border-radius: 14px; background: var(--t2-bg); }
.rv-field { display: grid; gap: 6px; flex: 1 1 280px; font-size: .8125rem; font-weight: 600; }
.rv-field .t2-route-dropdown { width: 100%; }
.rv .t2-live-map-window, .rv .t2-live-map-window .route-map-shell, .rv .t2-live-map-window .route-map { min-height: 460px; }
.t2-live-map-window { min-height: 520px; overflow: hidden; border: 1px solid var(--t2-line); border-radius: 13px; }
.t2-live-map-window .route-map-shell, .t2-live-map-window .route-map { height: 100%; min-height: 520px; }
.t2-live-indicator { display: inline-flex; align-items: center; gap: 7px; color: var(--t2-muted); font-size: 0.75rem; white-space: nowrap; }
.t2-live-indicator i { width: 8px; height: 8px; border-radius: 50%; background: #22a85a; box-shadow: 0 0 0 3px rgba(34, 168, 90, .18); }
.t2-route-details { display: grid; gap: 16px; }
.t2-route-detail { gap: 18px; }
.t2-route-detail > .t2-sub { margin: 0; }
.t2-active-trip { display: grid; gap: 14px; padding-top: 1em; border-top: 1px solid var(--t2-line); }
.t2-active-trip h3 { margin: 0; color: var(--t2-ink); font-size: 1rem; }
.t2-active-trip .t2-sub { margin-top: 4px; }
.t2-eta-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 10px; }
.t2-eta-summary > span { display: grid; gap: 6px; padding: 0.75em; border-radius: 11px; background: var(--t2-bg); color: var(--t2-muted); font-size: 0.6875rem; }
.t2-eta-summary b { color: var(--t2-ink); font-size: 0.8125rem; }
.t2-timeline { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
.t2-timeline-stop { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 10px; min-height: 52px; }
.t2-timeline-stop:not(:last-child)::after { position: absolute; top: 14px; bottom: -1px; left: 6px; width: 2px; content: ''; background: var(--t2-track); }
.t2-timeline-dot { z-index: 1; width: 12px; height: 12px; margin-top: 3px; border: 2px solid #168044; border-radius: 50%; background: #fff; }
.t2-timeline-stop--done .t2-timeline-dot { background: #168044; }
.t2-timeline-stop--current .t2-timeline-dot { background: #075d35; box-shadow: 0 0 0 3px var(--t2-soft); }
.t2-timeline-stop > div { display: grid; gap: 3px; padding-bottom: 0.75em; }
.t2-timeline-stop strong { color: var(--t2-ink); font-size: 0.8125rem; }
.t2-timeline-stop span:not(.t2-timeline-dot), .t2-timeline-stop small { color: var(--t2-muted); font-size: 0.6875rem; }
.t2-tab, .t2-chip {
  min-height: 40px; padding: 0 1em; border: 1px solid var(--t2-line); border-radius: 999px;
  background: var(--t2-card); color: var(--t2-ink); font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer;
}
.t2-tab[aria-pressed='true'], .t2-chip[aria-pressed='true'] { background: var(--t2-green); border-color: var(--t2-green); color: #fff; }
.t2-role { display: flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: var(--t2-muted); }
.t2-role select, .t2-field select, .t2-field input {
  min-height: 40px; padding: 0 0.75em; border: 1px solid var(--t2-line); border-radius: 10px;
  background: var(--t2-card); color: var(--t2-ink); font: inherit; font-size: 0.875rem; box-sizing: border-box; width: 100%;
}
.t2-role select { width: auto; }
.t2-card { padding: 1.375em; background: var(--t2-card); border: 1px solid var(--t2-line); border-radius: 20px; color: var(--t2-ink); display: flex; flex-direction: column; gap: 16px; }
.t2-card h2, .t2-card h3 { margin: 0; font-size: 1.125rem; font-weight: 600; }
.t2-card p { margin: 0; }
.t2-sub { font-size: 0.8125rem; color: var(--t2-muted); }
.t2-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: start; }
.t2-admin-route-list { display: grid; gap: 10px; }
.t2-admin-route-list h3 { margin: 0; color: var(--t2-ink); font-size: 0.9375rem; }
.t2-admin-route-list article { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 0.875em; border: 1px solid var(--t2-line); border-radius: 12px; background: var(--t2-bg); }
.t2-admin-route-list article > div { display: grid; gap: 4px; }
.t2-admin-route-list article strong { color: var(--t2-ink); font-size: 0.8125rem; }
.t2-admin-route-list article span { color: var(--t2-muted); font-size: 0.6875rem; }
.t2-admin-assignments .t2-form { align-items: end; }
.t2-admin-assignments .t2-form .t2-field--full { grid-column: 1 / -1; }
.t2-admin-assignments .t2-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.t2-form { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.t2-manual-position { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: end; padding: 0.875em; border: 1px solid var(--t2-line); border-radius: 12px; background: var(--t2-bg); }
.t2-manual-position .t2-field { min-width: 0; }
.t2-manual-position .t2-btn { min-height: 40px; }
.t2-field { display: flex; flex-direction: column; gap: 6px; font-size: 0.8125rem; font-weight: 600; min-width: 0; }
.t2-field--full { grid-column: 1 / -1; }
.t2-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
.t2-row .t2-field { flex: 1; min-width: 140px; }
.t2-btn {
  min-height: 44px; padding: 0 1.125em; border: 2px solid var(--t2-green); border-radius: 12px;
  font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer; background: var(--t2-card); color: var(--t2-green);
}
.t2-btn--solid { background: var(--t2-green); color: #fff; }
.t2-btn:disabled { opacity: .5; cursor: not-allowed; }
.t2-link { background: none; border: 0; padding: 0; color: var(--t2-green); font: inherit; font-weight: 600; cursor: pointer; text-align: left; }
.t2-msg { padding: 0.625em 0.875em; border-radius: 10px; font-size: 0.875rem; background: var(--t2-soft); color: var(--t2-green); }
.t2-msg--error { background: var(--t2-red-bg); color: var(--t2-red); }
.t2-pill { display: inline-flex; align-items: center; padding: 0.375em 0.75em; border-radius: 999px; font-size: 0.8125rem; font-weight: 600; white-space: nowrap; background: var(--t2-soft); color: var(--t2-green); }
.t2-pill--Idle { background: var(--t2-bg); color: var(--t2-muted); }
.t2-pill--Maintenance { background: var(--t2-red-bg); color: var(--t2-red); }
.t2-pill--Unloading-at-Landfill { background: var(--t2-amber-bg); color: var(--t2-amber); }
.t2-pill--En-Route, .t2-pill--Not-dispatched { background: var(--t2-amber-bg); color: var(--t2-amber); }
.t2-arrival { padding: 1em 1.125em; border-radius: 14px; background: var(--t2-bg); display: flex; flex-direction: column; gap: 4px; }
.t2-arrival strong { font-size: 1.375rem; color: var(--t2-green); }
.t2-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 0.8125rem; color: var(--t2-muted); }
.t2-meta b { display: block; font-size: 0.9375rem; color: var(--t2-ink); }
.t2-seg { display: flex; gap: 5px; }
.t2-seg i { flex: 1; height: 7px; border-radius: 4px; background: var(--t2-track); }
.t2-seg i.is-done { background: var(--t2-green); }
.t2-seg-label { display: flex; justify-content: space-between; font-size: 0.875rem; font-weight: 600; margin-bottom: 8px; }
.t2-callout { padding: 0.75em 0.875em; border-radius: 12px; border: 1px solid var(--t2-green); background: var(--t2-soft); font-size: 0.875rem; }
.t2-tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
.t2-tile { padding: 1em 1.125em; border: 1px solid var(--t2-line); border-radius: 16px; background: var(--t2-card); color: var(--t2-ink); }
.t2-tile span { display: block; font-size: 0.8125rem; color: var(--t2-muted); }
.t2-tile strong { font-size: 1.875rem; }
.t2-scroll { max-width: 100%; overflow-x: auto; }
.t2-table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
.t2-table th, .t2-table td { padding: 0.625em 0.75em; text-align: left; border-bottom: 1px solid var(--t2-line); white-space: nowrap; }
.t2-table th { font-size: 0.75rem; color: var(--t2-muted); font-weight: 600; }
.t2-qr { display: flex; gap: 14px; align-items: center; padding: 0.75em; border: 1px dashed var(--t2-line); border-radius: 12px; }
.t2-qr svg, .t2-qr img { width: 84px; height: 84px; flex: none; object-fit: contain; }
.t2-qr code { font-size: 0.8125rem; word-break: break-all; }
.t2-details { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; font-size: 0.8125rem; color: var(--t2-muted); }
.t2-details b { display: block; font-size: 0.875rem; color: var(--t2-ink); }
.t2-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.t2-combo { position: relative; display: flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: var(--t2-muted); }
.t2-combo-box { position: relative; }
.t2-combo input { min-height: 40px; width: 220px; padding: 0 2em 0 0.75em; border: 1px solid var(--t2-line); border-radius: 10px; background: var(--t2-card); color: var(--t2-ink); font: inherit; font-size: 0.875rem; box-sizing: border-box; }
.t2-combo-clear { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 26px; height: 26px; border: 0; border-radius: 50%; background: transparent; color: var(--t2-muted); font-size: 1.125rem; cursor: pointer; }
.t2-combo-list { position: absolute; z-index: 20; top: calc(100% + 4px); right: 0; width: 220px; max-height: 220px; overflow-y: auto; margin: 0; padding: 0.25em; list-style: none; background: var(--t2-card); border: 1px solid var(--t2-line); border-radius: 12px; box-shadow: 0 8px 20px rgba(15, 90, 60, .14); }
.t2-combo-list li { padding: 0.5625em 0.625em; border-radius: 8px; font-size: 0.875rem; color: var(--t2-ink); cursor: pointer; }
.t2-combo-list li.is-active, .t2-combo-list li:hover { background: var(--t2-soft); }
.t2-combo-list li[aria-selected='true'] { font-weight: 700; color: var(--t2-green); }
.t2-combo-list .t2-combo-empty { color: var(--t2-muted); cursor: default; }
.t2-combo input:focus-visible, .t2-combo-clear:focus-visible { outline: 3px solid #1f9d63; outline-offset: 2px; }
.tracking-layout--full { align-items: start; }
.t2-tab:focus-visible, .t2-chip:focus-visible, .t2-btn:focus-visible, .t2-link:focus-visible { outline: 3px solid #1f9d63; outline-offset: 2px; }
@media (max-width: 1100px) { .t2-grid { grid-template-columns: 1fr; } .t2-tiles { grid-template-columns: 1fr 1fr; } }
@media (max-width: 640px) { .t2-form, .t2-details, .t2-meta, .t2-manual-position { grid-template-columns: 1fr; } .t2-tiles { grid-template-columns: 1fr; } .t2-live-map-window, .t2-live-map-window .route-map-shell, .t2-live-map-window .route-map { min-height: 360px; } .rv-toolbar .t2-btn { width: 100%; } .rv .t2-live-map-window, .rv .t2-live-map-window .route-map-shell, .rv .t2-live-map-window .route-map { min-height: 360px; } }
@media (max-width: 1100px) {
  .t2-scroll { overflow: visible; }
  .t2-table, .t2-table tbody { display: block; width: 100%; }
  .t2-table thead { display: none; }
  .t2-table tbody { display: grid; gap: 10px; }
  .t2-table tr { display: grid; min-width: 0; grid-template-columns: minmax(0, 1fr); overflow: hidden; border: 1px solid var(--t2-line); border-radius: 10px; background: var(--t2-card); }
  .t2-table td { display: grid; min-width: 0; grid-template-columns: minmax(5.5rem, .8fr) minmax(0, 1.2fr); align-items: start; gap: 8px; white-space: normal; overflow-wrap: anywhere; }
  .t2-table td[data-label]::before { color: var(--t2-muted); font-size: .75rem; font-weight: 700; line-height: 1.4; content: attr(data-label); }
  .t2-table td[colspan] { display: block; }
  .t2-table td[colspan]::before { content: none; }
}
@media (min-width: 1101px) {
  .t2-table--history { table-layout: fixed; }
  .t2-table--history th, .t2-table--history td { white-space: normal; overflow-wrap: anywhere; }
}
`

/* --------------------------- small pieces --------------------------- */

function QrBadge({ code, image }) {
  return (
    <div className="t2-qr">
      {image
        ? <img src={image} alt={`Truck QR code for ${code}`} />
        : <span className="t2-sub">QR image not available</span>}
      <div><p className="t2-sub">Truck QR code value</p><code>{code}</code></div>
    </div>
  )
}

function Pill({ value }) {
  const label = STATUSES.find(([status]) => status === value)?.[1] || value
  const className = label.replace(/\s+/g, '-')
  return <span className={`t2-pill t2-pill--${className}`}>{label}</span>
}

function ProgressSegments({ done, total }) {
  return (
    <div>
      <div className="t2-seg-label"><span>Collection progress</span><span>{done} of {total} streets</span></div>
      <div className="t2-seg" role="progressbar" aria-label="Collection progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? 'is-done' : ''} />)}
      </div>
    </div>
  )
}

function StopList({ stops }) {
  return (
    <ol className="tracking-stops">
      {stops.map((stop) => (
        <li className={stop.state === 'pending' ? 'tracking-stop' : `tracking-stop tracking-stop--${stop.state}`} key={stop.name}>
          <i aria-hidden="true" />
          <div>
            <strong>{stop.name}</strong>
            <span>
              {stop.state === 'done' && `Completed · arrived ${fmtTime(stop.arrivedAt)}`}
              {stop.state === 'current' && `Collecting now · arrived ${fmtTime(stop.arrivedAt)}`}
              {stop.state === 'pending' && 'Upcoming'}
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}

/* ---------------- BR-2: Resident & Guest route view ---------------- */

function ResidentView({
  routes,
  tickets,
  selectedRouteIds,
  onToggleRoute,
  onSelectAllRoutes,
  onClearRoutes,
  userLocation,
  locating,
  locationError,
  onShowLocation,
  onClearLocation,
}) {
  const routeDropdownRef = useRef(null)
  const activeTickets = tickets.filter((ticket) => ticket.status === 'ACTIVE' && ticket.route)
  const { locations: liveGuideLocations, error: liveGuideError } = useGuideLiveLocations(routes.length > 0)
  const liveRouteIds = new Set(liveGuideLocations
    .map((location) => location.route_id)
    .filter((routeId) => typeof routeId === 'string'))
  const selectedRoutes = selectedRouteIds.length
    ? routes.filter((route) => selectedRouteIds.includes(route.id))
    : routes.filter((route) => liveRouteIds.has(route.id))
  const mapRoutes = selectedRoutes.map((route) => {
    const activeTicket = activeTickets.find((ticket) => ticket.routeId === route.id)
    const stops = activeTicket
      ? stopsFor(activeTicket.truckDetails, activeTicket, route)
      : route.streets.map((street) => ({ ...street, state: 'pending', routeName: route.name }))
    return { id: route.id, name: route.name, stops: stops.map((stop) => ({ ...stop, routeName: route.name })) }
  })
  const mapTrucks = selectedRoutes.flatMap((route) => {
    const liveRouteLocations = guideLocationsNearAssignedRoute(liveGuideLocations, route.id, route.streets)
      .map((location) => {
        const position = [location.lat, location.lng]
        const currentIndex = nearestRouteCheckpointIndex(route.streets, position)
        const currentStreet = currentIndex >= 0 ? route.streets[currentIndex].name : null
        return {
          position,
          title: 'Collection truck',
          subtitle: `${route.name}${currentStreet ? ` · ${currentStreet}` : ' · Guide GPS'}`,
        }
      })
    if (liveRouteLocations.length) return liveRouteLocations
    return activeTickets
      .filter((ticket) => ticket.routeId === route.id)
      .filter((ticket) => Number.isFinite(ticket.latitude) && Number.isFinite(ticket.longitude))
      .filter((ticket) => nearestRouteCheckpointIndex(route.streets, [ticket.latitude, ticket.longitude]) >= 0)
      .map((ticket) => {
        const state = tripState(ticket)
        const currentStreet = state.current >= 0 ? route.streets[state.current]?.name : null
        return {
          position: [ticket.latitude, ticket.longitude],
          title: `Truck ${ticket.truckCode}`,
          subtitle: `${route.name}${currentStreet ? ` · ${currentStreet}` : ' · Guide GPS'}`,
        }
      })
  })

  useEffect(() => {
    const closeOnOutsideClick = (event) => {
      if (routeDropdownRef.current?.open && !routeDropdownRef.current.contains(event.target)) {
        routeDropdownRef.current.open = false
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [])

  function toggleRoute(routeId) {
    onToggleRoute(routeId)
    if (routeDropdownRef.current) routeDropdownRef.current.open = false
  }

  function selectRoutes(action) {
    action()
    if (routeDropdownRef.current) routeDropdownRef.current.open = false
  }

  return (
    <div className="t2-route-tracking rv">
      <section id="live-collection-map" className="t2-card t2-live-map-card" aria-labelledby="live-map-title">
        <div className="rv-head">
          <div>
            <h2 id="live-map-title">Live collection map</h2>
            <p className="t2-sub" role="status">
              {mapTrucks.length
                ? 'Truck icons show live positions only while the Guide is within 50 m of a mapped route point.'
                : selectedRoutes.length
                  ? liveGuideError
                    ? 'Live truck location is temporarily unavailable.'
                    : 'No Guide is sharing a location within 50 m of a mapped route point on these routes.'
                  : routes.length
                    ? 'Choose a route, or show your location to find the closest one.'
                    : 'No collection routes are available yet. Please check back later.'}
            </p>
          </div>
          {routes.length > 0 && <span className="t2-live-indicator"><i /> Updates every 5 seconds</span>}
        </div>

        <div className="rv-toolbar">
          {routes.length > 0 && <div className="rv-field">
            <span>Route</span>
            <details ref={routeDropdownRef} className="t2-route-dropdown">
              <summary>{selectedRouteIds.length ? `${selectedRouteIds.length} of ${routes.length} routes selected` : 'Choose routes to track'}</summary>
              <div className="t2-route-dropdown-menu">
                <div className="t2-route-dropdown-actions">
                  <button type="button" className="t2-link" onClick={() => selectRoutes(onSelectAllRoutes)}>Select all</button>
                  <button type="button" className="t2-link" onClick={() => selectRoutes(onClearRoutes)} disabled={!selectedRouteIds.length}>Clear</button>
                </div>
                <div className="t2-route-options">
                  {routes.map((route) => {
                    const count = activeTickets.filter((ticket) => ticket.routeId === route.id).length
                    return <label key={route.id} className="t2-route-option">
                      <input type="checkbox" checked={selectedRouteIds.includes(route.id)} onChange={() => toggleRoute(route.id)} />
                      <span><strong>{route.name}</strong><small>{count ? `${count} truck${count === 1 ? '' : 's'} in route` : 'No active truck'}</small></span>
                    </label>
                  })}
                </div>
              </div>
            </details>
          </div>}
          <button type="button" className="t2-btn t2-btn--solid" onClick={onShowLocation} disabled={locating}>
            {locating ? 'Locating…' : userLocation ? 'Refresh my location' : 'Show my location'}
          </button>
          {userLocation && <button type="button" className="t2-btn" onClick={onClearLocation}>Clear location</button>}
        </div>
        {locationError && <p className="t2-msg t2-msg--error" role="alert">{locationError}</p>}
        <div className="t2-live-map-window">
          <RouteMap
            routes={mapRoutes}
            trucks={mapTrucks}
            showStopMarkers={false}
            userLocation={userLocation}
            onRequestUserLocation={onShowLocation}
          />
        </div>
        <p className="t2-sub">Your location is requested only when you tap, and stays on this device.</p>
      </section>

      {selectedRoutes.length > 0 && <section className="t2-route-details" aria-label="Route and truck details">
        {selectedRoutes.map((route) => {
          const routeTickets = activeTickets.filter((ticket) => ticket.routeId === route.id)
          return (
            <article key={route.id} className="t2-card t2-route-detail">
              <header className="t2-route-picker-heading">
                <div><h2>{route.name}</h2>{route.description && <p className="t2-sub">{route.description}</p>}</div>
                <span className={`t2-pill ${routeTickets.length ? '' : 't2-pill--Idle'}`}>{routeTickets.length ? 'Active' : 'Not dispatched'}</span>
              </header>
              {!routeTickets.length
                ? <p className="t2-sub">No active trip. Times will appear when the truck starts this route.</p>
                : routeTickets.map((ticket) => (
                      <ActiveTripDetails
                        key={ticket.id}
                        ticket={ticket}
                        route={route}
                        tickets={tickets}
                        liveLocation={guideLocationsNearAssignedRoute(liveGuideLocations, route.id, route.streets)[0]}
                      />
                  ))}
            </article>
          )
        })}
      </section>}
    </div>
  )
}

function ActiveTripDetails({ ticket, route, tickets, liveLocation }) {
  const { actualTimes, estimates, sampleCount } = estimateArrivals(ticket, route, tickets)
  const nextEstimatedAt = [...estimates.values()][0]
  const remaining = formatRemaining(nextEstimatedAt)
  const livePosition = liveLocation ? [liveLocation.lat, liveLocation.lng] : null
  const liveCurrentIndex = nearestRouteCheckpointIndex(route.streets, livePosition)
  const currentIndex = liveLocation
    ? liveCurrentIndex
    : ticket.gpsCurrentIndex >= 0
      ? ticket.gpsCurrentIndex
      : tripState(ticket).current
  const stops = stopsFor(ticket.truckDetails, ticket, route, currentIndex)
  const currentStreet = currentIndex >= 0
    ? route.streets[currentIndex]?.name
    : liveLocation ? null : ticket.truckDetails.currentStreet || null
  const displayStreets = mergeRouteStreets(route.streets)

  return (
    <section className="t2-active-trip" aria-label={`Truck ${ticket.truckCode} trip details`}>
      <div className="t2-route-picker-heading">
        <div><h3>Truck {ticket.truckCode} · {ticket.plate}</h3><p className="t2-sub">Trip {ticket.no} · {ticket.status.toLowerCase()}</p></div>
        <span className="t2-pill">In route</span>
      </div>
      <div className="t2-eta-summary">
        <span>Route started<b>{formatDateTime(ticket.routeStart)}</b></span>
        <span>Current street<b>{currentStreet || (liveLocation ? 'Between mapped streets' : 'Waiting for GPS near a mapped street')}</b></span>
        <span>{ticket.guideAssigned ? 'Next estimated arrival' : 'Estimated route arrival'}<b>
          {nextEstimatedAt
            ? formatDateTime(nextEstimatedAt)
            : ticket.estimatedArrivalAt
              ? formatDateTime(ticket.estimatedArrivalAt)
              : 'Not enough timing history'}
        </b></span>
        <span>{ticket.guideAssigned ? 'Estimated time to next stop' : 'Estimated time remaining'}<b>
          {remaining || (ticket.estimatedArrivalAt ? formatRemaining(ticket.estimatedArrivalAt) : 'Unavailable')}
        </b></span>
      </div>
      <ol className="t2-timeline">
        {displayStreets.map((street) => {
          const streetStops = street.checkpointIndexes.map((index) => stops[index])
          const state = street.checkpointIndexes.includes(currentIndex)
            ? 'current'
            : streetStops.some((stop) => stop.state === 'done')
              ? 'done'
              : 'pending'
          const actualAt = street.checkpointIndexes
            .map((index) => actualTimes.get(index))
            .filter(Boolean)
            .sort((first, second) => new Date(first) - new Date(second))[0]
          const estimatedAt = street.checkpointIndexes.map((index) => estimates.get(index)).find(Boolean)
          const arrivalText = state === 'current' && liveLocation
            ? `Truck nearby · Live GPS (within ${ROUTE_STREET_MATCH_RADIUS_METERS} m)`
            : actualAt
              ? `${state === 'done' ? 'Completed' : 'Arrived'} · ${formatDateTime(actualAt)}`
              : estimatedAt
                ? `Estimated arrival · ${formatDateTime(estimatedAt)}`
                : 'Upcoming · estimate unavailable'
          const completedAt = ticket.checkpoints
            .filter((checkpoint) => normalizeStreetName(checkpoint.streetName) === normalizeStreetName(street.name))
            .map((checkpoint) => checkpoint.completedAt)
            .filter(Boolean)
            .sort((first, second) => new Date(first) - new Date(second))[0]
          return (
            <li key={normalizeStreetName(street.name)} className={`t2-timeline-stop t2-timeline-stop--${state}`}>
              <span className="t2-timeline-dot" aria-hidden="true" />
              <div><strong>{street.name}</strong><span>{arrivalText}</span>{completedAt && <small>Collection finished · {formatDateTime(completedAt)}</small>}</div>
            </li>
          )
        })}
      </ol>
      <p className="t2-sub">{!ticket.guideAssigned && ticket.estimatedArrivalAt
        ? 'This arrival time was entered by the administrator at dispatch. Actual times can vary with traffic and collection conditions.'
        : sampleCount
          ? `Estimates use ${sampleCount} recorded route segment${sampleCount === 1 ? '' : 's'} from this route. Actual times can vary with traffic and collection conditions.`
          : 'Estimated times will appear after trips on this route have recorded checkpoint timings.'}</p>
    </section>
  )
}

/* ------------------ BR-1: Admin QR scan & trip ticket ------------------ */

const EMPTY_TRUCK_FORM = { plate: '', id: '', type: '', driverName: '', crew: '' }

function isFutureEta(value) {
  return !value || new Date(value).getTime() > Date.now()
}

function AdminPanel({ trucks, tickets, routes, guides, scanLog, workingId, currentUserId, isSuperAdmin, onScan, onRegister, onStart, onSetPosition, onSelectTruck, onComplete, onStatus }) {
  const [code, setCode] = useState('')
  const [message, setMessage] = useState(null)
  const [verifiedScan, setVerifiedScan] = useState(null)
  const [showRegister, setShowRegister] = useState(false)
  const [form, setForm] = useState(EMPTY_TRUCK_FORM)
  const [routeId, setRouteId] = useState(routes[0]?.id || '')
  const [assignmentTruckId, setAssignmentTruckId] = useState('')
  const [assignmentRouteId, setAssignmentRouteId] = useState('')
  const [assignmentGuideId, setAssignmentGuideId] = useState('')
  const [assignmentEta, setAssignmentEta] = useState('')
  const [ticketGuideId, setTicketGuideId] = useState('')
  const [ticketEta, setTicketEta] = useState('')
  const [pendingDispatch, setPendingDispatch] = useState(null)
  const [working, setWorking] = useState(false)

  const truck = trucks.find((t) => t.id === workingId)
  const ticket = truck && tickets.find((t) => t.truckId === truck.id && t.status === 'ACTIVE')
  const selectedRouteId = routeId || routes[0]?.id || ''
  const route = ticket?.route || routes.find((item) => item.id === selectedRouteId)
  const state = tripState(ticket)
  const stops = truck && ticket ? stopsFor(truck, ticket, route) : []
  const nextStreet = stops[state.current + 1]
  const currentStreet = route?.streets[state.current]
  const [positionCheckpointId, setPositionCheckpointId] = useState('')
  const selectedPositionCheckpointId = route?.streets.some((street) => street.id === positionCheckpointId)
    ? positionCheckpointId
    : currentStreet?.id || nextStreet?.id || ''
  const started = Boolean(ticket && ticket.status === 'ACTIVE')
  const canRecordTrip = Boolean(isSuperAdmin || truck?.adminId === currentUserId)
  const manageableActiveTrucks = trucks.filter((item) =>
    tickets.some((activeTicket) => activeTicket.truckId === item.id && activeTicket.status === 'ACTIVE'),
  )
  const availableTrucks = trucks.filter((item) =>
    (isSuperAdmin || item.adminId === currentUserId) &&
    ['IDLE', 'ROUTE_COMPLETED'].includes(item.status) &&
    !tickets.some((activeTicket) => activeTicket.truckId === item.id && activeTicket.status === 'ACTIVE'),
  )
  const activeTickets = tickets.filter((item) =>
    item.status === 'ACTIVE' && item.route,
  )
  const completedOrUnloadingTrucks = trucks.filter((item) =>
    ['ROUTE_COMPLETED', 'UNLOADING_LANDFILL'].includes(item.status),
  )
  const assignedGuideIds = new Set(activeTickets.map((item) => item.guide?.id).filter(Boolean))
  const availableGuides = guides.filter((guide) => !assignedGuideIds.has(guide.id))
  const dispatchTruck = pendingDispatch && trucks.find((item) => item.id === pendingDispatch.truckId)
  const dispatchRoute = pendingDispatch && routes.find((item) => item.id === pendingDispatch.routeId)
  const dispatchGuide = pendingDispatch && guides.find((item) => item.id === pendingDispatch.guideId)

  function updateForm(e) { setForm((f) => ({ ...f, [e.target.name]: e.target.value })) }

  async function runAction(action, successText) {
    setWorking(true)
    setMessage(null)
    try {
      await action()
      setMessage({ text: successText })
      return true
    } catch (requestError) {
      setMessage({ error: true, text: requestError.message || 'The action could not be completed.' })
      return false
    } finally {
      setWorking(false)
    }
  }

  async function submitScan(e) {
    e.preventDefault()
    setWorking(true)
    try {
      const qrCodeValue = code.trim()
      const result = await onScan(qrCodeValue)
      setVerifiedScan({ truckId: result.truck.id, qrCodeValue })
      setMessage({
        text: `Truck ${result.truck.displayId} verified. Scan once to dispatch; Guide GPS will update the current street automatically.`,
      })
      setCode('')
    } catch (requestError) {
      setMessage({ error: true, text: requestError.message || 'The QR code could not be verified.' })
    } finally {
      setWorking(false)
    }
  }

  function requestDispatchConfirmation(truckId, routeId, guideId, eta, source) {
    if (!guideId && !eta) {
      setMessage({ error: true, text: 'Assign a Guide or enter an estimated arrival time before dispatch.' })
      return
    }
    if (!isFutureEta(eta)) {
      setMessage({ error: true, text: 'Estimated arrival must be in the future.' })
      return
    }
    setMessage(null)
    setPendingDispatch({ truckId, routeId, guideId, eta, source })
  }

  async function confirmDispatch() {
    if (!pendingDispatch) return
    const saved = await runAction(
      () => onStart(pendingDispatch.truckId, pendingDispatch.routeId, pendingDispatch.guideId, pendingDispatch.eta),
      'Route assigned and trip started.',
    )
    if (!saved) return
    if (pendingDispatch.source === 'qr') setVerifiedScan(null)
    else {
      onSelectTruck(pendingDispatch.truckId)
      setAssignmentTruckId('')
      setAssignmentRouteId('')
      setAssignmentGuideId('')
      setAssignmentEta('')
    }
    setPendingDispatch(null)
  }

  async function submitAssignment(event) {
    event.preventDefault()
    if (!assignmentTruckId || !assignmentRouteId) return
    requestDispatchConfirmation(assignmentTruckId, assignmentRouteId, assignmentGuideId, assignmentEta, 'assignment')
  }

  function submitTripStart() {
    requestDispatchConfirmation(truck.id, selectedRouteId, ticketGuideId, ticketEta, 'qr')
  }

  async function submitPosition() {
    const selectedStop = route?.streets.find((street) => street.id === selectedPositionCheckpointId)
    if (!ticket || !selectedStop) return
    const saved = await runAction(
      () => onSetPosition(ticket.id, selectedStop.id),
      `Truck position set to ${selectedStop.name}.`,
    )
    if (saved) setPositionCheckpointId(selectedStop.id)
  }

  async function submitRegister(e) {
    e.preventDefault()
    setWorking(true)
    try {
      const result = await onRegister(form)
      setMessage({ text: `Truck ${result.truck.displayId} registered. Its QR code is ready below.` })
      setForm(EMPTY_TRUCK_FORM)
      setShowRegister(false)
    } catch (requestError) {
      setMessage({ error: true, text: requestError.message || 'The truck could not be registered.' })
    } finally {
      setWorking(false)
    }
  }

  return (
    <>
      <section className="t2-card t2-admin-assignments" aria-labelledby="admin-route-assignments-title">
        <div>
          <h2 id="admin-route-assignments-title">Route assignments</h2>
          <p className="t2-sub">Assign routes to your trucks. Any admin can update any truck’s status or current stop; QR check-ins remain limited to the assigned administrator.</p>
        </div>
        <div className="t2-tiles">
          <div className="t2-tile"><span>Active routes</span><strong>{activeTickets.length}</strong></div>
          <div className="t2-tile"><span>Idle trucks</span><strong>{trucks.filter((item) => item.status === 'IDLE').length}</strong></div>
          <div className="t2-tile"><span>Route completed</span><strong>{trucks.filter((item) => item.status === 'ROUTE_COMPLETED').length}</strong></div>
        </div>
        {message && <p className={`t2-msg${message.error ? ' t2-msg--error' : ''}`} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
        <form className="t2-form" onSubmit={submitAssignment}>
          <label className="t2-field">Idle or route-completed truck
            <select value={assignmentTruckId} onChange={(event) => setAssignmentTruckId(event.target.value)} required>
              <option value="">Select an available truck</option>
              {availableTrucks.map((item) => <option key={item.id} value={item.id}>{item.displayId} · {item.plate} · {item.status.replaceAll('_', ' ').toLowerCase()}</option>)}
            </select>
          </label>
          <label className="t2-field">Active route
            <select value={assignmentRouteId} onChange={(event) => setAssignmentRouteId(event.target.value)} required>
              <option value="">Choose a route</option>
              {routes.filter((item) => item.isActive !== false).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="t2-field">Guide (optional)
            <select value={assignmentGuideId} onChange={(event) => setAssignmentGuideId(event.target.value)}>
              <option value="">No Guide · use estimated arrival</option>
              {availableGuides.map((guide) => <option key={guide.id} value={guide.id}>{guide.fullName}</option>)}
            </select>
          </label>
          <label className="t2-field">Estimated route arrival{assignmentGuideId ? ' (optional)' : ''}
            <input type="datetime-local" value={assignmentEta} onChange={(event) => setAssignmentEta(event.target.value)} required={!assignmentGuideId} />
          </label>
          <div className="t2-field t2-field--full">
            <button className="t2-btn t2-btn--solid" type="submit" disabled={working || !assignmentTruckId || !assignmentRouteId || (!assignmentGuideId && !assignmentEta)}>
              Review and confirm dispatch
            </button>
          </div>
        </form>

        <div className="t2-admin-route-list">
          <h3>Active routes and manual stop selection</h3>
          {activeTickets.length ? activeTickets.map((activeTicket) => (
            <article key={activeTicket.id}>
              <div><strong>{activeTicket.truckCode} · {activeTicket.route.name}</strong><span>{activeTicket.truckDetails.currentStreet || 'Awaiting first stop'} · Trip {activeTicket.no}</span></div>
              <button className="t2-btn" type="button" onClick={() => onSelectTruck(activeTicket.truckId)}>Set route stop</button>
            </article>
          )) : <p className="t2-sub">There are no active route assignments.</p>}
        </div>

        <div className="t2-admin-route-list">
          <h3>Route completed and landfill unloading</h3>
          {completedOrUnloadingTrucks.length ? completedOrUnloadingTrucks.map((item) => (
            <article key={item.id}>
              <div><strong>{item.displayId} · {item.plate}</strong><span>{STATUSES.find(([status]) => status === item.status)?.[1]}</span></div>
              <button
                className="t2-btn"
                type="button"
                disabled={working}
                onClick={() => runAction(
                  () => onStatus(item.id, item.status === 'ROUTE_COMPLETED' ? 'UNLOADING_LANDFILL' : 'IDLE'),
                  item.status === 'ROUTE_COMPLETED' ? 'Truck marked as unloading at the landfill.' : 'Unloading complete; truck is idle.',
                )}
              >
                {item.status === 'ROUTE_COMPLETED' ? 'Mark unloading at landfill' : 'Finish unloading · set idle'}
              </button>
            </article>
          )) : <p className="t2-sub">No trucks are waiting for route completion or landfill unloading.</p>}
        </div>
      </section>

      <div className="t2-grid">
      <div className="t2-card">
        <div>
          <h2>Manage truck position and QR check-ins</h2>
          <p className="t2-sub">Start trips and record stop check-ins with the truck QR. For an active trip, admins can also select the current route stop manually. Assigned Guides can share phone GPS after dispatch.</p>
        </div>

        <form className="t2-row" onSubmit={submitScan}>
          <label className="t2-field">
            Unique truck QR code
            <input list="qr-codes" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan QR code value" required />
            <datalist id="qr-codes">{trucks.filter((t) => isSuperAdmin || t.adminId === currentUserId).map((t) => <option key={t.id} value={t.qr} />)}</datalist>
          </label>
          <button className="t2-btn t2-btn--solid" type="submit" disabled={working}>{working ? 'Checking…' : 'Verify QR scan'}</button>
        </form>

        {message && <p className={`t2-msg${message.error ? ' t2-msg--error' : ''}`} role={message.error ? 'alert' : 'status'}>{message.text}</p>}

        {!showRegister ? (
          <button type="button" className="t2-link" onClick={() => setShowRegister(true)}>Truck has no QR code? Register new truck</button>
        ) : (
          <form className="t2-form" onSubmit={submitRegister}>
            <label className="t2-field">Plate number<input name="plate" value={form.plate} onChange={updateForm} maxLength={20} required /></label>
            <label className="t2-field">Truck ID<input name="id" value={form.id} onChange={updateForm} maxLength={32} placeholder="e.g. B-15" required /></label>
            <label className="t2-field">Vehicle type<input name="type" value={form.type} onChange={updateForm} maxLength={80} placeholder="Compactor" required /></label>
            <label className="t2-field">Driver name<input name="driverName" value={form.driverName} onChange={updateForm} maxLength={120} /></label>
            <label className="t2-field t2-field--full">Crew details<input name="crew" value={form.crew} onChange={updateForm} maxLength={500} /></label>
            <div className="t2-actions t2-field--full">
              <button className="t2-btn t2-btn--solid" type="submit" disabled={working}>{working ? 'Registering…' : 'Register & generate QR'}</button>
              <button className="t2-btn" type="button" onClick={() => setShowRegister(false)}>Cancel</button>
            </div>
          </form>
        )}

        <div>
          <h3>QR checks this session</h3>
          {scanLog.length === 0 ? <p className="t2-sub">No scans yet this session.</p> : (
            <div className="t2-scroll">
              <table className="t2-table">
                <thead><tr><th>Time</th><th>Truck</th><th>Event</th><th>Ticket</th></tr></thead>
                <tbody>{scanLog.slice(0, 5).map((l, i) => <tr key={i}><td data-label="Time">{fmtTime(l.time)}</td><td data-label="Truck">{l.truckId}</td><td data-label="Event">{l.event}</td><td data-label="Ticket">{l.ticket}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="t2-card">
        {!truck ? (
          <>
            <h2>Trip ticket</h2>
            <p className="t2-sub">Verify an assigned truck’s QR code or register a truck to continue.</p>
            <label className="t2-field">Or choose an active truck to manage its route position
              <select
                value=""
                onChange={(event) => {
                  setVerifiedScan(null)
                  onSelectTruck(event.target.value)
                }}
                disabled={!manageableActiveTrucks.length}
              >
                <option value="">{manageableActiveTrucks.length ? 'Choose an active truck' : 'No active trucks available'}</option>
                {manageableActiveTrucks.map((item) => {
                  const activeTicket = tickets.find((entry) => entry.truckId === item.id && entry.status === 'ACTIVE')
                  return <option key={item.id} value={item.id}>{item.displayId}{activeTicket?.route?.name ? ` · ${activeTicket.route.name}` : ''}</option>
                })}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="t2-details">
              <span>Truck ID<b>{truck.displayId}</b></span>
              <span>Plate<b>{truck.plate}</b></span>
              <span>Vehicle<b>{truck.type}</b></span>
              <span>Driver / crew<b>{truck.crew}</b></span>
              <span>Assigned admin<b>{truck.admin}</b></span>
            </div>
            <QrBadge code={truck.qr} image={truck.qrImage} />

            <label className="t2-field">Operational status
              <select value={truck.status} disabled={working} onChange={(e) => runAction(() => onStatus(truck.id, e.target.value), 'Truck status updated.')}>{STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>

            {!ticket ? (
              <>
                <label className="t2-field">Route for this trip
                  <select value={selectedRouteId} onChange={(event) => setRouteId(event.target.value)} required>
                    <option value="">Choose a route</option>
                    {routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="t2-field">Guide (optional)
                  <select value={ticketGuideId} onChange={(event) => setTicketGuideId(event.target.value)}>
                    <option value="">No Guide · use estimated arrival</option>
                    {availableGuides.map((guide) => <option key={guide.id} value={guide.id}>{guide.fullName}</option>)}
                  </select>
                </label>
                <label className="t2-field">Estimated route arrival{ticketGuideId ? ' (optional)' : ''}
                  <input type="datetime-local" value={ticketEta} onChange={(event) => setTicketEta(event.target.value)} required={!ticketGuideId} />
                </label>
                <button className="t2-btn t2-btn--solid" type="button" disabled={!selectedRouteId || (!ticketGuideId && !ticketEta) || ['MAINTENANCE', 'UNLOADING_LANDFILL'].includes(truck.status) || working || verifiedScan?.truckId !== truck.id} onClick={submitTripStart}>
                  Review and confirm dispatch
                </button>
                {verifiedScan?.truckId !== truck.id && <p className="t2-sub">Scan this truck’s unique QR code to start its route.</p>}
                {truck.status === 'MAINTENANCE' && <p className="t2-sub">A truck under maintenance cannot start a trip.</p>}
                {truck.status === 'UNLOADING_LANDFILL' && <p className="t2-sub">Finish unloading at the landfill and set this truck to Idle before starting another route.</p>}
              </>
            ) : (
              <>
                <div className="tracking-route-title">
                  <div><span className="t2-sub">Trip ticket · {ticket.date}</span><h2>{ticket.no}</h2></div>
                  <Pill value={truck.status} />
                </div>
                <div className="t2-details"><span>Route<b>{route?.name || 'Route not found'}</b></span></div>
                <div className="t2-manual-position">
                  <label className="t2-field" htmlFor="manual-route-position">Set truck position on route
                    <select
                      id="manual-route-position"
                      value={selectedPositionCheckpointId}
                      onChange={(event) => setPositionCheckpointId(event.target.value)}
                      disabled={!started || !route?.streets.length || working}
                    >
                      {!route?.streets.length && <option value="">No route stops available</option>}
                      {route?.streets.map((street) => (
                        <option key={street.id} value={street.id}>{street.sequence}. {street.name}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="t2-btn"
                    type="button"
                    disabled={!started || !selectedPositionCheckpointId || working}
                    onClick={submitPosition}
                  >
                    {working ? 'Saving…' : 'Set current location'}
                  </button>
                </div>
                <div className="t2-actions">
                  <button className="t2-btn" type="button" disabled={!started || !canRecordTrip || working} onClick={() => runAction(() => onComplete(ticket.id), 'Route completion recorded.')}>Record route completion</button>
                </div>
                <p className="t2-sub">Guide GPS automatically sets the current street when the truck is within 50 m of a mapped route point. QR scanning is only needed to activate the trip.</p>
                {!canRecordTrip && <p className="t2-sub">Any admin can change this truck’s stop or status. Route completion is limited to its assigned administrator.</p>}
                <div className="t2-meta">
                  <span>Route start<b>{fmtTime(ticket.routeStart)}</b></span>
                  <span>Route completion<b>{fmtTime(ticket.routeEnd)}</b></span>
                </div>
                <ProgressSegments done={state.done} total={ticket.total} />
                <StopList stops={stops} />
              </>
            )}
          </>
        )}
      </div>
    </div>
    {pendingDispatch && dispatchTruck && dispatchRoute && (
      <ModalDialog
        titleId="tracking-dispatch-confirm-title"
        onClose={() => !working && setPendingDispatch(null)}
      >
        <div className="t2-card">
          <p className="tracking-eyebrow">Admin dispatch confirmation</p>
          <h2 id="tracking-dispatch-confirm-title">Confirm truck and route</h2>
          <div className="t2-details">
            <span>Truck<b>{dispatchTruck.displayId} · {dispatchTruck.plate}</b></span>
            <span>Vehicle<b>{dispatchTruck.type}</b></span>
            <span>Driver / crew<b>{dispatchTruck.crew}</b></span>
            <span>Route<b>{dispatchRoute.name}</b></span>
            <span>Guide<b>{dispatchGuide?.fullName || 'Not assigned'}</b></span>
            <span>Estimated arrival<b>{pendingDispatch.eta
              ? new Date(pendingDispatch.eta).toLocaleString()
              : 'GPS tracking after Guide starts sharing'}</b></span>
          </div>
          <p className="t2-sub">Stops: {dispatchRoute.streets.map((street) => street.name).join(' → ') || 'No stops configured'}</p>
          {message?.error && <p className="t2-msg t2-msg--error" role="alert">{message.text}</p>}
          <div className="t2-actions">
            <button type="button" className="t2-btn" disabled={working} onClick={() => setPendingDispatch(null)}>Back to dispatch</button>
            <button type="button" className="t2-btn t2-btn--solid" disabled={working} onClick={confirmDispatch}>
              {working ? 'Starting route…' : 'Confirm and start route'}
            </button>
          </div>
        </div>
      </ModalDialog>
    )}
    </>
  )
}

/* --------- BR-3: Fleet monitoring, history & export (Admin/Superadmin) --------- */

function FleetPanel({ trucks, tickets }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [vehicle, setVehicle] = useState('')
  const [status, setStatus] = useState('')
  const [format, setFormat] = useState('CSV')

  const liveTrucks = trucks.filter((t) => (!vehicle || t.id === vehicle) && (!status || t.status === status))
  const history = tickets.filter((t) => (!vehicle || t.truckId === vehicle) && (!from || t.date >= from) && (!to || t.date <= to))
  const rows = reportRows(history, trucks)
  const durations = history.map(minutesBetween).filter((m) => m !== null)
  const streetsCovered = history.reduce((sum, t) => sum + tripState(t).done, 0)
  const avg = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null

  return (
    <div className="t2-stack" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="t2-card">
        <h2>Database trip and fleet filters</h2>
        <div className="t2-row">
          <label className="t2-field">From<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="t2-field">To<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="t2-field">Vehicle
            <select value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
              <option value="">All vehicles</option>
              {trucks.map((t) => <option key={t.id} value={t.id}>{t.id} · {t.plate}</option>)}
            </select>
          </label>
          <label className="t2-field">Operational status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="t2-tiles">
        <div className="t2-tile"><span>Active vehicles</span><strong>{trucks.filter((t) => t.status === 'ACTIVE').length}</strong></div>
        <div className="t2-tile"><span>Trips in range</span><strong>{history.length}</strong></div>
        <div className="t2-tile"><span>Streets covered</span><strong>{streetsCovered}</strong></div>
        <div className="t2-tile"><span>Avg turnaround</span><strong>{avg === null ? '—' : `${avg} min`}</strong></div>
      </div>

      <div className="t2-card">
        <h2>Live fleet</h2>
        <div className="t2-scroll">
          <table className="t2-table">
            <thead><tr><th>Truck</th><th>Plate</th><th>Assigned admin</th><th>Status</th><th>Active ticket</th><th>Current street</th><th>Progress</th></tr></thead>
            <tbody>
              {liveTrucks.map((truck) => {
                const ticket = tickets.find((t) => t.truckId === truck.id && t.date === new Date().toLocaleDateString('en-CA'))
                  || tickets.find((t) => t.truckId === truck.id)
                const state = tripState(ticket)
                const streets = ticket?.route?.streets || []
                const currentStreet = state.current >= 0 ? streets[state.current]?.name : state.arrival === 'Completed' ? 'Route completed' : truck.currentStreet || '—'
                return (
                  <tr key={truck.id}>
                    <td data-label="Truck">{truck.displayId}</td><td data-label="Plate">{truck.plate}</td><td data-label="Assigned admin">{truck.admin}</td><td data-label="Status"><Pill value={truck.status} /></td>
                    <td data-label="Active ticket">{ticket?.no ?? '—'}</td>
                    <td data-label="Current street">{currentStreet}</td>
                    <td data-label="Progress">{state.done} of {streets.length}</td>
                  </tr>
                )
              })}
              {liveTrucks.length === 0 && <tr><td colSpan={7}>No vehicles match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="t2-card">
        <div className="t2-bar" style={{ marginBottom: 0 }}>
          <div><h2>Trip history & route performance</h2><p className="t2-sub">{history.length} database trip ticket{history.length === 1 ? '' : 's'} match the filters.</p></div>
          <div className="t2-row">
            <label className="t2-field">Export format
              <select value={format} onChange={(e) => setFormat(e.target.value)}><option>PDF</option><option>Excel</option><option>CSV</option></select>
            </label>
            <button className="t2-btn t2-btn--solid" type="button" disabled={!rows.length} onClick={() => exportReport(format, rows)}>Export {format}</button>
          </div>
        </div>
        <div className="t2-scroll">
          <table className="t2-table t2-table--history">
            <thead><tr>{REPORT_HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((row) => <tr key={row[0]}>{row.map((cell, i) => <td key={i} data-label={REPORT_HEAD[i]}>{i === 1 ? fmtDate(cell) : cell}</td>)}</tr>)}
              {rows.length === 0 && <tr><td colSpan={REPORT_HEAD.length}>No trip tickets in this range.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------- page ------------------------------- */

export default function TrackingPage() {
  const { user, status: authStatus } = useAuth()
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role)
  const [view, setView] = useState('resident')
  const [trucks, setTrucks] = useState([])
  const [qrImages, setQrImages] = useState({})
  const [routes, setRoutes] = useState([])
  const [tickets, setTickets] = useState([])
  const [guides, setGuides] = useState([])
  const [selectedRouteIds, setSelectedRouteIds] = useState([])
  const [scanLog, setScanLog] = useState([])
  const [workingId, setWorkingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [userLocation, setUserLocation] = useState(null)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const refreshInFlight = useRef(false)

  const refresh = useCallback(async () => {
    if (authStatus === 'loading' || refreshInFlight.current) return
    refreshInFlight.current = true
    setError('')
    try {
      const tripsRequest = isAdmin
        ? authenticatedRequest('/trips?limit=100')
        : publicRequest('/trips/public')
      const [truckResponse, routeResponse, tripResponse, guideResponse] = await Promise.all([
        isAdmin ? authenticatedRequest('/trucks/manage?limit=100') : Promise.resolve({ data: [] }),
        publicRequest('/routes'),
        tripsRequest,
        isAdmin ? authenticatedRequest('/users/roles?limit=100') : Promise.resolve({ data: [] }),
      ])
      const normalizedTickets = (tripResponse.data || []).map(normalizeTicket)
      const normalizedRoutes = (routeResponse.data || []).map(normalizeRoute)
      setTickets(normalizedTickets)
      setRoutes(normalizedRoutes)
      setGuides((guideResponse.data || []).filter((account) => account.role === 'GUIDE' && account.status === 'ACTIVE'))
      setSelectedRouteIds((current) => current.filter((id) => normalizedRoutes.some((route) => route.id === id)))
      setTrucks((truckResponse.data || []).map((truck) => ({
        ...normalizeTruck(truck, normalizedTickets),
        qrImage: qrImages[truck.id] || '',
      })))
    } catch (requestError) {
      setError(requestError.message || 'Tracking data could not be loaded.')
    } finally {
      refreshInFlight.current = false
      setLoading(false)
    }
  }, [authStatus, isAdmin, qrImages])

  useEffect(() => {
    Promise.resolve().then(refresh)
  }, [refresh])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, isAdmin ? 30000 : 60000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [isAdmin, refresh])

  useEffect(() => {
    if (isAdmin) return undefined
    let active = true
    let requestPending = false
    async function refreshLiveTrips() {
      if (!active || document.visibilityState !== 'visible' || authStatus === 'loading' || requestPending) return
      requestPending = true
      try {
        const response = await publicRequest('/trips/public?status=ACTIVE')
        if (active) {
          const activeTickets = (response.data || []).map(normalizeTicket)
          setTickets((current) => [
            ...current.filter((ticket) => ticket.status !== 'ACTIVE'),
            ...activeTickets,
          ])
        }
      } catch (requestError) {
        if (active) setError(requestError.message || 'Live trip data could not be refreshed.')
      } finally {
        requestPending = false
      }
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshLiveTrips()
    }

    const timer = window.setInterval(refreshLiveTrips, 60000)
    const controller = new AbortController()
    watchTrackingUpdates(refreshLiveTrips, { signal: controller.signal })
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      controller.abort()
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [authStatus, isAdmin])

  const tabs = isAdmin
    ? [
        { id: 'tickets', label: 'Route assignments' },
        { id: 'fleet', label: 'Trip history' },
      ]
    : [{ id: 'resident', label: 'Route map' }]
  const activeView = tabs.some((t) => t.id === view) ? view : isAdmin ? 'tickets' : 'resident'
  const visibleRouteIds = selectedRouteIds

  function toggleRoute(routeId) {
    setSelectedRouteIds((current) => {
      return current.includes(routeId)
        ? current.filter((id) => id !== routeId)
        : [...current, routeId]
    })
  }

  const showDeviceLocation = useCallback(async () => {
    setLocationError('')
    if (!Capacitor.isNativePlatform() && !window.isSecureContext) {
      setLocationError('Device location requires HTTPS in a browser. Use a secure HTTPS site and allow location access, or open the native app.')
      return
    }
    setLocating(true)
    try {
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      })
      const location = [position.coords.latitude, position.coords.longitude]
      setUserLocation(location)
      const closestRouteId = nearestRouteId(routes, location)
      if (closestRouteId) setSelectedRouteIds([closestRouteId])
    } catch (locationRequestError) {
      const message = locationRequestError?.message?.toLowerCase() || ''
      if (locationRequestError?.code === 1 || message.includes('permission')) {
        setLocationError('Location permission was denied. Allow location access in your device or browser settings and try again.')
      } else if (locationRequestError?.code === 3 || message.includes('timeout')) {
        setLocationError('The location request timed out. Check that location services are enabled and try again.')
      } else {
        setLocationError('Device location is unavailable. Check location services and permissions, then try again.')
      }
    } finally {
      setLocating(false)
    }
  }, [routes])

  const showLocationAndScrollToMap = useCallback(() => {
    document.getElementById('live-collection-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    showDeviceLocation()
  }, [showDeviceLocation])

  async function handleScan(raw) {
    const { data } = await authenticatedRequest(`/trucks/qr/${encodeURIComponent(raw.trim())}`)
    const truck = trucks.find((item) => item.id === data.id)
    if (!truck) throw new Error('The scanned truck is not in the current fleet list. Refresh and try again.')
    if (user.role === 'ADMIN' && truck.adminId !== user.id) throw new Error('Only the administrator assigned to this truck can record its trips.')
    setQrImages((current) => ({ ...current, [truck.id]: data.qrCode }))
    setTrucks((current) => current.map((item) => item.id === truck.id ? { ...item, qrImage: data.qrCode } : item))
    setWorkingId(truck.id)
    const activeTrip = tickets.find((ticket) => ticket.truckId === truck.id && ticket.status === 'ACTIVE')
    setScanLog((current) => [{
      time: new Date().toISOString(),
      truckId: truck.displayId,
      event: 'QR code verified',
      ticket: activeTrip?.no || 'No active trip',
    }, ...current])
    return {
      truck: { ...truck, qrImage: data.qrCode },
    }
  }

  async function handleRegister(form) {
    const body = {
      truckId: form.id.trim().toUpperCase(),
      plateNumber: form.plate.trim().toUpperCase(),
      vehicleType: form.type.trim(),
      ...(user.role === 'ADMIN' ? { adminId: user.id } : {}),
      ...(form.driverName.trim() ? { driverName: form.driverName.trim() } : {}),
      ...(form.crew.trim() ? { crew: form.crew.trim() } : {}),
    }
    const { data } = await authenticatedRequest('/trucks', { method: 'POST', body })
    setQrImages((current) => ({ ...current, [data.id]: data.qrCode }))
    await refresh()
    const truck = normalizeTruck(data, tickets)
    truck.qrImage = data.qrCode
    setWorkingId(truck.id)
    return { truck }
  }

  async function startRoute(truckId, routeId, guideId, eta) {
    await authenticatedRequest('/trips', {
      method: 'POST',
      body: {
        truckId,
        routeId,
        ...(guideId ? { guideId } : {}),
        ...(eta ? { estimatedArrivalAt: new Date(eta).toISOString() } : {}),
      },
    })
    await refresh()
  }

  async function setTripPosition(tripId, routeCheckpointId) {
    await authenticatedRequest(`/trips/${tripId}/position`, {
      method: 'PATCH',
      body: { routeCheckpointId },
    })
    await refresh()
  }

  async function completeRoute(tripId) {
    await authenticatedRequest(`/trips/${tripId}/complete`, { method: 'POST', body: {} })
    await refresh()
  }

  async function setStatus(truckId, nextStatus) {
    await authenticatedRequest(`/trucks/${truckId}`, {
      method: 'PUT',
      body: { status: nextStatus },
    })
    await refresh()
  }

  if (loading) return <AppStartupLoader message="Loading routes and current truck positions…" />

  return (
    <div className="tracking-app">
      <style>{TRACKING_STYLES}</style>
      <SiteNavbar />
      {!isAdmin && <TrackingHero onShowLocation={showLocationAndScrollToMap} />}
      <main className="tracking-main">
        {isAdmin ? (
          <header className="tracking-heading">
            <p className="tracking-eyebrow">GARBAGE TRUCK TRACKING</p>
            <h1>Waste collection tracking</h1>
            <p>See live truck positions when an assigned Guide shares GPS, plus admin-recorded route stops and collection progress.</p>
          </header>
        ) : null}

        {error && <p className="t2-msg t2-msg--error" role="alert">{error}</p>}
        {loading && <p className="t2-msg" role="status">Loading live truck and trip data…</p>}
        {tabs.length > 1 && (
          <div className="t2-tabs" role="group" aria-label="Tracking views" style={{ marginBottom: 20 }}>
            {tabs.map((t) => (
              <button key={t.id} type="button" className="t2-tab" aria-pressed={activeView === t.id} onClick={() => setView(t.id)}>{t.label}</button>
            ))}
          </div>
        )}

        {activeView === 'resident' && (
          <ResidentView
            routes={routes}
            tickets={tickets}
            selectedRouteIds={visibleRouteIds}
            onToggleRoute={toggleRoute}
            onSelectAllRoutes={() => setSelectedRouteIds(routes.map((route) => route.id))}
            onClearRoutes={() => setSelectedRouteIds([])}
            userLocation={userLocation}
            locating={locating}
            locationError={locationError}
            onShowLocation={showDeviceLocation}
            onClearLocation={() => {
              setUserLocation(null)
              setLocationError('')
            }}
          />
        )}
        {activeView === 'tickets' && (
          <AdminPanel
            trucks={trucks} tickets={tickets} routes={routes} guides={guides} scanLog={scanLog} workingId={workingId}
            currentUserId={user.id} isSuperAdmin={user.role === 'SUPER_ADMIN'}
            onScan={handleScan} onRegister={handleRegister} onStart={startRoute}
            onSetPosition={setTripPosition}
            onSelectTruck={setWorkingId}
            onComplete={completeRoute} onStatus={setStatus}
          />
        )}
        {activeView === 'fleet' && <FleetPanel trucks={trucks} tickets={tickets} />}
      </main>
    </div>
  )
}
