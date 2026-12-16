import { useState, useEffect } from 'react'
import ToolButton from './ToolButton'
import { PORTAL_TILE_CATALOG } from '../config/portalTiles'
import ActionPopup from './ActionPopup'
import { getTheme, THEME_EVENT, usesTopNav } from '../lib/theme'
import { appsForLocation } from '../lib/apps'
import { ROLE_LEVELS } from '../lib/roles'
import { toolGlyph } from '../lib/toolGlyphs'
import { getTiles, getDayOneTrackerAppointments, getTours, getLeaderboard, getAppSettings } from '../lib/api'

// Shared Drive uses an inline icon path in the main layout; mirror it here so
// the custom-role layout can render the same tile.
const DRIVE_ICON = 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z'

const TILE_ICONS = {
  training: 'M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5',
  dayOne: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 9 2 2 4-4',
  facility: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5M12 12.75h.008v.008H12v-.008z',
  more: 'M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z',
  memos: 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z',
  till: 'M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z',
  groupX: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
  eventCalendar: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5m-9-6h.008v.008H12v-.008ZM12 15h.008v.008H12V15Zm0 2.25h.008v.008H12v-.008ZM9.75 15h.008v.008H9.75V15Zm0 2.25h.008v.008H9.75v-.008ZM7.5 15h.008v.008H7.5V15Zm0 2.25h.008v.008H7.5v-.008Zm6.75-4.5h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V15Zm0 2.25h.008v.008h-.008v-.008Zm2.25-4.5h.008v.008H16.5v-.008Zm0 2.25h.008v.008H16.5V15Z',
  tours: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5',
  reporting: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z',
  marketing: 'M3.75 3v11.25A2.25 2.25 0 0 0 6 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0 1 18 16.5h-2.25m-7.5 0h7.5m-7.5 0-1 3m8.5-3 1 3m0 0 .5 1.5m-.5-1.5h-9.5m0 0-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6',
  tickets: 'M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z',
  availability: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  coaching: 'M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z',
  marketingNeeds: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25ZM6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z',
  marketingResearch: 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z',
  workflowMaps: 'M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z',
  ghlScripts: 'M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z',
  dayOneCalendar: 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5m-9-6h.008v.008H12v-.008ZM12 15h.008v.008H12V15Zm0 2.25h.008v.008H12v-.008ZM9.75 15h.008v.008H9.75V15Zm0 2.25h.008v.008H9.75v-.008ZM7.5 15h.008v.008H7.5V15Zm0 2.25h.008v.008H7.5v-.008Zm6.75-4.5h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V15Zm0 2.25h.008v.008h-.008v-.008Zm2.25-4.5h.008v.008H16.5v-.008Zm0 2.25h.008v.008H16.5V15Z',
  leaderboard: 'M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-4.5A3.375 3.375 0 0 0 13.125 10.875h-2.25A3.375 3.375 0 0 0 7.5 14.25v4.5m6-15V3.375c0-.621-.504-1.125-1.125-1.125h-.75a1.125 1.125 0 0 0-1.125 1.125V3.75m3 0h-3',
  commNotes: 'M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.399-.49c1.583-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z',
  hr: 'M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Zm6-10.125a1.875 1.875 0 1 1-3.75 0 1.875 1.875 0 0 1 3.75 0Zm1.294 6.336a6.721 6.721 0 0 1-3.17.789 6.721 6.721 0 0 1-3.168-.789 3.376 3.376 0 0 1 6.338 0Z',
  helpCenter: 'M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z',
  notifications: 'M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0',
  ordering: 'M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 0 0-16.536-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z',
  receipts: 'M9 14.25l6-6m4.5-3.493V21.75l-3.75-1.5-3.75 1.5-3.75-1.5-3.75 1.5V4.757c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0c1.1.128 1.907 1.077 1.907 2.185zM9.75 9h.008v.008H9.75V9zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 4.5h.008v.008h-.008V13.5zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z',
  inventory: 'm20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z',
  media: 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z',
  // arrows-right-left
  // clipboard-document-check
  projects: 'M11.35 3.836c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m8.9-4.414c.376.023.75.05 1.124.08 1.131.094 1.976 1.057 1.976 2.192V16.5A2.25 2.25 0 0 1 18 18.75h-2.25m-7.5-10.5H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V18.75m-7.5-10.5h6.375c.621 0 1.125.504 1.125 1.125v9.375m-8.25-3 1.5 1.5 3-3.75',
  // squares-2x2
  hub: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
  workflowTransfer: 'M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5',
  adsManager: 'M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253 1.076.523 2.144.81 3.205.09.333.06.694-.116.99a3 3 0 0 1-5.198-3c.19-.33.09-.75-.11-1.07m4.614-.135a48.176 48.176 0 0 1 5.795 1.256c.24.068.492.02.694-.135a3.001 3.001 0 0 0 0-4.512.703.703 0 0 0-.694-.135 48.174 48.174 0 0 1-5.795 1.256m0 2.27V6.66',
  blog: 'M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 0 1-2.25 2.25M16.5 7.5V18a2.25 2.25 0 0 0 2.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 0 0 2.25 2.25h13.5M6 7.5h3v3H6v-3Z',
  forms: 'M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2z',
  quizzes: 'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  nps: 'M8 10.5h8m-8 3h5m-5 6.5 -3 2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8z',
  analytics: 'M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z',
}

// Vendor ordering sub-tiles (opens via the "Ordering" tile in Tools)
const ORDERING_LINKS = [
  { label: 'SportLife Distribution', description: 'Supplements', url: 'https://sportlifedistribution.com/my-account/' },
  { label: 'MyCoke', description: 'Beverages', url: 'https://www.my-coke.com/' },
  // TODO: replace with real Walter E. Nelson ordering portal URL
  { label: 'Walter E. Nelson', description: 'Supplies', url: 'https://www.walterenelson.com/' },
]

// Role hierarchy and the Apps list both moved to lib/ — the Press nav's
// pinned-tab picker has to agree with this board about both, and it cannot
// import from a component.

// With an href the tile is a link, so right-click offers "Open in New Tab"
// (the launcher's menu, or the browser's own) and Ctrl/middle-click work too.
// A plain left-click still opens the tool in place.
// Sections for the WCS Tools board's Grouped view, matched on the tile's label.
// Anything not listed lands in "More tools", so a new tile is never lost.
const TOOL_GROUPS = [
  { title: 'On the floor', labels: ['Coaching', 'Group X', 'Courts & Pool', 'D1 Availability', 'Training'] },
  { title: 'Team & tasks', labels: ['Tickets', 'Comm Notes', 'Memos', 'Hub', 'Projects', 'Help Center'] },
  { title: 'Sales & marketing', labels: ['Marketing', 'Event Calendar'] },
  { title: 'Money & stock', labels: ['Inventory', 'Receipts', 'Till', 'Ordering'] },
  { title: 'Files', labels: ['Shared Drive', 'HR Docs'] },
  { title: 'More tools', labels: [] },
]
function toolGroupOf(label) {
  const i = TOOL_GROUPS.findIndex(g => g.labels.some(l => l.toLowerCase() === String(label).toLowerCase()))
  return (i === -1 ? TOOL_GROUPS.length - 1 : i) + 1
}

function SvgTileButton({ onClick, href, iconPath, label, desc, badge, star, last, live }) {
  const Tag = href ? 'a' : 'button'
  const glyph = toolGlyph(label)
  const handleClick = href
    ? (e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        onClick?.()
      }
    : onClick
  return (
    <Tag
      href={href}
      onClick={handleClick}
      className={(last ? 'portal-tile--last ' : '') + "portal-tile group relative flex flex-col items-center justify-center gap-3 rounded-[14px] bg-surface border border-border p-4 h-40 overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-[1px] hover:shadow-[0_8px_32px_rgba(0,0,0,0.12)]"}
    >
      {star && (
        <svg viewBox="0 0 24 24" fill="currentColor" className="portal-tile__star absolute top-2.5 left-2.5 w-3.5 h-3.5 text-amber-400">
          <path d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z" />
        </svg>
      )}
      {badge > 0 && (
        <span className="portal-tile__badge absolute top-3 right-3 min-w-[20px] h-5 flex items-center justify-center rounded-full bg-wcs-red text-white text-xs font-bold px-1.5">
          {badge}
        </span>
      )}
      <div className={`portal-tile__icon flex items-center justify-center w-12 h-12 rounded-full bg-bg transition-all duration-200${glyph ? ' has-glyph' : ''}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="portal-tile__line w-7 h-7">
          <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
        </svg>
        {/* WCS only (CSS shows it): a two-tone icon in the tool's own colour */}
        {glyph && (
          <svg viewBox="0 0 256 256" fill={glyph.c} className="portal-tile__glyph" aria-hidden="true">
            {glyph.p.map(([d, faint], i) => <path key={i} d={d} opacity={faint ? 0.2 : undefined} />)}
          </svg>
        )}
      </div>
      <div className="portal-tile__text text-center min-w-0">
        {/* line-clamp-2 truncates a long custom tile name with an ellipsis
            instead of wrapping it freely, to keep the tile's fixed height. */}
        <span className="portal-tile__label block text-base font-semibold text-text-primary line-clamp-2 leading-tight">{label}</span>
        <span className="portal-tile__desc block text-xs font-medium text-tile-sub uppercase tracking-[0.8px] mt-1">{desc}</span>
        {live && <span className={`portal-tile__live is-${live.tone || 'info'}`}>{live.text}</span>}
      </div>
    </Tag>
  )
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const MOTIVATIONAL_MESSAGES = [
  "Every membership changes a life!",
  "You're building something great!",
  "Consistency wins the race!",
  "Your energy is contagious!",
  "Champions are made daily!",
  "Keep pushing — results follow!",
  "Be the reason someone smiles today!",
  "Small wins add up to big results!",
  "You've got this!",
  "Make today count!",
  "Progress, not perfection!",
  "Lead by example!",
  "Your effort matters!",
  "Stay hungry, stay humble!",
  "One more rep, one more sale!",
]

function getMotivationalMessage() {
  // Rotate every 10 minutes based on timestamp
  const slot = Math.floor(Date.now() / (10 * 60 * 1000))
  return MOTIVATIONAL_MESSAGES[slot % MOTIVATIONAL_MESSAGES.length]
}

// Writes only when the order really changes, so a re-render costs no restyle.
function setOrder(el, n) { const v = String(n); if (el.style.order !== v) el.style.order = v }

export default function ToolGrid({ only, exclude, driveInTools, abcUrl, abcLocation, location, visibleTools, locationId, onCalendar, onTrainerAvail, onLeaderboard, onHR, onHelpCenter, onTicketsBoard, onDrive, onCommunicationNotes, onReporting, onMarketingSection, onEventCalendar, onMemos, onInventory, onReceipts, onForms, onQuizzes, onNps, onAdsManager, onWorkflowTransfer, onHub, onProjects, onGroupX, onFacility, onTill, onCoaching, onTraining, onGhlScripts, userRole, userName, marketingAddon, marketingCaps, customReports, live }) {
  // DECLARED HERE, ABOVE EVERY READER. It used to sit ~200 lines further down,
  // next to the leaderboard score card that first needed it, which was fine
  // until marketingCells started reading it from further up: a `const` is in
  // the temporal dead zone before its declaration, so the read threw
  // "Cannot access 'roleIdx' before initialization" on every render and the
  // portal home came up blank. Nothing below cares where it is declared, and
  // the top of the component is the only place that cannot break again.
  const roleIdx = ROLE_LEVELS[userRole] ?? 0

  const [customTiles, setCustomTiles] = useState([])
  const [activeGroup, setActiveGroup] = useState(null)
  const [showOrdering, setShowOrdering] = useState(false)
  const [showMarketing, setShowMarketing] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [tilesLoaded, setTilesLoaded] = useState(false)
  const [calendarBadge, setCalendarBadge] = useState(0)
  const [leaderboardData, setLeaderboardData] = useState(null)
  const [showPointsInfo, setShowPointsInfo] = useState(false)
  const [motivationalMsg, setMotivationalMsg] = useState(getMotivationalMessage())
  const [tourUrl, setTourUrl] = useState(null)
  const [dayoneUrl, setDayoneUrl] = useState(null)
  const [vipUrl, setVipUrl] = useState(null)
  const [actionPopup, setActionPopup] = useState(null) // { title, url } or null
  const [theme, setThemeState] = useState(getTheme)
  const press = usesTopNav(theme) // Press and Athletic share this shell
  // WCS Tools board: 'grouped' sections or one 'az' grid. Kept per browser.
  const [toolsView, setToolsView] = useState(() => { try { return localStorage.getItem('wcs-tools-view') === 'az' ? 'az' : 'grouped' } catch { return 'grouped' } })
  const chooseToolsView = (v) => { setToolsView(v); try { localStorage.setItem('wcs-tools-view', v) } catch { /* private mode */ } }
  const groupedTools = theme === 'wcs' && only === 'tools'
  // `only` lets the Press theme give each column its own tab — 'apps' or
  // 'tools' — without duplicating any of the role, location and custom-tile
  // filtering below. Unset = both columns, the classic board.
  const showApps = only !== 'tools'
  const showTools = only !== 'apps'
  // Tiles the shell already offers elsewhere. The Press nav carries Calendar,
  // Leaderboard and Reporting as tabs, so repeating them on the board is noise.
  const omitted = new Set(exclude || [])

  useEffect(() => {
    const onChange = () => setThemeState(getTheme())
    window.addEventListener(THEME_EVENT, onChange)
    return () => window.removeEventListener(THEME_EVENT, onChange)
  }, [])

  // Press sorts both boards alphabetically. The tiles are a long sequence of
  // JSX conditionals rather than a list, so sorting the source would mean
  // restructuring the whole render; instead each grid is sorted after paint by
  // setting CSS `order`, which grid honors.
  //
  // No dep array on purpose: tiles arrive asynchronously (custom tiles, badge
  // counts) and every render re-sorts, which is self-correcting and cheap at a
  // few dozen nodes.
  useEffect(() => {
    if (!press) {
      // Leaving the theme must not strand tiles at a stale order.
      document.querySelectorAll('.portal-tile').forEach(el => { el.style.order = '' })
      return
    }
    document.querySelectorAll('.portal-tile-grid').forEach(grid => {
      const all = [...grid.querySelectorAll(':scope > .portal-tile')]
      // WCS Tools board, Grouped view: tiles fall under their section heading,
      // A-Z within it. Headings are real grid items given an order just ahead
      // of their section; a section with no tiles hides its heading.
      if (grid.dataset.view === 'grouped') {
        const label = (el) => (el.querySelector('.portal-tile__label')?.textContent || '').trim()
        const sorted = all
          .map((el, i) => ({ el, key: label(el), i, g: toolGroupOf(label(el)) }))
          .sort((a, b) => a.g - b.g || a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }) || a.i - b.i)
        const used = new Set()
        sorted.forEach(({ el, g }, idx) => { setOrder(el, g * 1000 + idx + 1); used.add(g) })
        grid.querySelectorAll(':scope > .portal-group-h').forEach(h => {
          const g = Number(h.dataset.group)
          setOrder(h, g * 1000)
          h.hidden = !used.has(g)
        })
        return
      }
      grid.querySelectorAll(':scope > .portal-group-h').forEach(h => { h.hidden = true })
      // "More" is a drawer for everything that did not fit, so it belongs after
      // the tiles it is a drawer for — alphabetizing it into the middle of the
      // board would read as just another tile.
      const last = all.filter(el => el.classList.contains('portal-tile--last'))
      const tiles = all.filter(el => !el.classList.contains('portal-tile--last'))
      const label = (el) => (el.querySelector('.portal-tile__label')?.textContent || '').trim()
      tiles
        .map((el, i) => ({ el, key: label(el), i }))
        // localeCompare so casing and punctuation sort the way a person reads
        // them; the original index breaks ties so the order stays stable.
        .sort((a, b) => a.key.localeCompare(b.key, undefined, { sensitivity: 'base' }) || a.i - b.i)
        .forEach(({ el }, idx) => { setOrder(el, idx) })
      last.forEach((el, i) => { setOrder(el, tiles.length + i) })
    })
  })

  useEffect(() => {
    if (locationId) {
      getTiles(locationId).then(res => {
        setCustomTiles(res.tiles || [])
      }).catch(() => {}).finally(() => setTilesLoaded(true))
    } else {
      setTilesLoaded(true)
    }

    // Fetch badge counts for combined calendar tile
    const slug = (location || 'salem').toLowerCase()
    const today = new Date()
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

    Promise.all([
      getDayOneTrackerAppointments({ location_slug: slug }).catch(() => ({ appointments: [] })),
      locationId ? getTours({ location_id: locationId, start_date: todayStr, end_date: todayStr }).catch(() => ({ tours: [] })) : Promise.resolve({ tours: [] }),
    ]).then(([dayOneRes, toursRes]) => {
      const apts = dayOneRes.appointments || []
      const todayKey = todayStr
      const todayDayOnes = apts.filter(a => {
        if (!a.appointment_time) return false
        const d = new Date(a.appointment_time)
        const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        return k === todayKey
      }).length
      const todayTours = (toursRes.tours || []).length
      setCalendarBadge(todayDayOnes + todayTours)
    })

    // Fetch action link URLs for this location
    getAppSettings('tour_url_' + slug).then(settings => {
      setTourUrl(settings['tour_url_' + slug] || null)
    }).catch(() => {})
    getAppSettings('dayone_url_' + slug).then(settings => {
      setDayoneUrl(settings['dayone_url_' + slug] || null)
    }).catch(() => {})
    getAppSettings('vip_url_' + slug).then(settings => {
      setVipUrl(settings['vip_url_' + slug] || null)
    }).catch(() => {})
  }, [locationId, location])

  useEffect(() => {
    // Under Press the score card this feeds is hidden and PointsChip in the nav
    // does the one read instead, so this would be a wasted report call.
    if (press) return
    const locationSlug = (location || 'salem').toLowerCase()
    getLeaderboard({ location_slug: locationSlug }).then(res => {
      setLeaderboardData(res)
    }).catch(() => {})
  }, [location, press])

  useEffect(() => {
    const interval = setInterval(() => {
      setMotivationalMsg(getMotivationalMessage())
    }, 10 * 60 * 1000)
    return () => clearInterval(interval)
  }, [])

  // Apps for this club, URLs already resolved (lib/apps handles the ABC
  // kiosk shim and Milwaukie's Zoho swap). Still honors the role's Tool
  // Visibility list, which lib/apps knows nothing about.
  const clubApps = appsForLocation({ location, abcUrl, abcLocation })
  const visibleApp = (t) => !(visibleTools && visibleTools.length > 0) || visibleTools.includes(t.id)

  const visibleCustomTiles = customTiles.filter(t => {
    if (!visibleTools || visibleTools.length === 0) return true
    const tileKey = 'tile:' + t.id
    if (visibleTools.includes(tileKey)) return true
    const hasTileKeys = visibleTools.some(k => k.startsWith('tile:'))
    if (!hasTileKeys) return true
    return false
  })

  const mainTiles = visibleCustomTiles.filter(t => !t.parent_id && t.section === 'main')
  const topLevelTiles = visibleCustomTiles.filter(t => !t.parent_id && t.section !== 'main')
  const childTiles = activeGroup ? visibleCustomTiles.filter(t => t.parent_id === activeGroup.id) : []

  if (activeGroup) {
    return (
      <div className="tg-page w-full max-w-4xl mx-auto px-8">
        <button
          onClick={() => setActiveGroup(null)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-surface text-text-muted hover:text-text-primary hover:border-text-muted transition-colors mb-4 mt-2"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Portal
        </button>
        <h2 className="text-lg font-bold text-text-primary mb-4">{activeGroup.label}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
          {childTiles.map((tile) => (
            <ToolButton key={'custom-' + tile.id} label={tile.label} description={tile.description || ''} emoji={tile.icon} url={tile.url} />
          ))}
          {childTiles.length === 0 && (
            <p className="col-span-4 text-center text-text-muted text-sm py-8">No items in this category yet</p>
          )}
        </div>
      </div>
    )
  }

  if (showOrdering) {
    return (
      <div className="tg-page w-full max-w-4xl mx-auto px-8">
        <button
          onClick={() => setShowOrdering(false)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-surface text-text-muted hover:text-text-primary hover:border-text-muted transition-colors mb-4 mt-2"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Portal
        </button>
        <h2 className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-4 shadow-sm">Ordering</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
          {ORDERING_LINKS.map((link) => (
            <ToolButton key={link.label} label={link.label} description={link.description} url={link.url} />
          ))}
        </div>
      </div>
    )
  }

  // What sits inside the Marketing folder. Each keeps EXACTLY the gate it had
  // as a top-level tile, so moving them changed where they live and nothing
  // about who can reach them. Built before the early returns below because the
  // board's own Marketing tile is shown only when this is non-empty.
  // The four Marketing Tracker sections are separate tiles, each gated on its
  // own capability (marketingAccess in App). Without caps (legacy callers) the
  // old tracker gate applies to all four.
  const hasMarketingCap = (cap) => (marketingCaps ? !!marketingCaps[cap] : (roleIdx >= ROLE_LEVELS.corporate || marketingAddon))
  const openSection = (section) => { setShowMarketing(false); onMarketingSection(section) }
  const marketingCells = [
    onMarketingSection && hasMarketingCap('tracker') && (
      <SvgTileButton key="tracker" href="#open/marketingTracker" onClick={() => openSection('tracker')}
        iconPath={TILE_ICONS.marketing} label="Tracker" desc="Campaigns" />
    ),
    onMarketingSection && hasMarketingCap('needs') && (
      <SvgTileButton key="needs" href="#open/marketingNeeds" onClick={() => openSection('needs')}
        iconPath={TILE_ICONS.marketingNeeds} label="Needs List" desc="Requests" />
    ),
    onMarketingSection && hasMarketingCap('research') && (
      <SvgTileButton key="research" href="#open/marketingResearch" onClick={() => openSection('research')}
        iconPath={TILE_ICONS.marketingResearch} label="Research" desc="Local events" />
    ),
    onMarketingSection && hasMarketingCap('workflows') && (
      <SvgTileButton key="workflows" href="#open/workflowMaps" onClick={() => openSection('workflows')}
        iconPath={TILE_ICONS.workflowMaps} label="Workflows" desc="Workflow maps" />
    ),
    // Workflows & Scripts moved in from the board; same 'ghlScripts' gate.
    onGhlScripts && (visibleTools || []).includes('ghlScripts') && (
      <SvgTileButton key="ghlScripts" href="#open/ghlScripts" onClick={() => { setShowMarketing(false); onGhlScripts() }}
        iconPath={TILE_ICONS.ghlScripts} label="Workflows & Scripts" desc="GHL SMS & call scripts" />
    ),
    onAdsManager && roleIdx >= ROLE_LEVELS.admin && (
      <SvgTileButton key="ads" href="#open/adsManager" onClick={() => { setShowMarketing(false); onAdsManager() }}
        iconPath={TILE_ICONS.adsManager} label="Ads Manager" desc="Build Meta ads" />
    ),
    // Owner-only; App passes the handler only to the owner.
    onWorkflowTransfer && (
      <SvgTileButton key="workflowTransfer" href="#open/workflowTransfer" onClick={() => { setShowMarketing(false); onWorkflowTransfer() }}
        iconPath={TILE_ICONS.workflowTransfer} label="Workflow Transfer" desc="GHL import / export" />
    ),
    onForms && (roleIdx >= ROLE_LEVELS.admin || (visibleTools || []).includes('forms')) && (
      <SvgTileButton key="forms" href="#open/forms" onClick={() => { setShowMarketing(false); onForms() }}
        iconPath={TILE_ICONS.forms} label="Forms" desc="Signups" />
    ),
    onQuizzes && (roleIdx >= ROLE_LEVELS.admin || (visibleTools || []).includes('quizzes')) && (
      <SvgTileButton key="quizzes" href="#open/quizzes" onClick={() => { setShowMarketing(false); onQuizzes() }}
        iconPath={TILE_ICONS.quizzes} label="Quiz Funnels" desc="Lead quizzes" />
    ),
  ].filter(Boolean)

  if (showMarketing) {
    return (
      <div className="tg-page w-full max-w-4xl mx-auto px-8">
        <button
          onClick={() => setShowMarketing(false)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-surface text-text-muted hover:text-text-primary hover:border-text-muted transition-colors mb-4 mt-2"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Portal
        </button>
        <h2 className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-4 shadow-sm">Marketing</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
          {marketingCells}
        </div>
      </div>
    )
  }

  // Tools that live inside the "More" drawer instead of on the Tools board.
  // Add an entry here to move a tile into the drawer; nothing else changes.
  // Each carries the same gate it would have had on the board, so More never
  // offers a screen the board itself would have withheld.
  const moreCells = [
    // Owner-only; App passes the handler only to the owner.
    onHub && (
      <SvgTileButton key="hub" href="#open/hub" onClick={() => { setShowMore(false); onHub() }}
        iconPath={TILE_ICONS.hub} label="Hub" desc="Your tasks" />
    ),
    onMemos && (visibleTools || []).includes('memos') && (
      <SvgTileButton key="memos" href="#open/memos" onClick={() => { setShowMore(false); onMemos() }}
        iconPath={TILE_ICONS.memos} label="Memos" desc="Monthly club memo" />
    ),
    onTill && (visibleTools || []).includes('till') && (
      <SvgTileButton key="till" href="#open/till" onClick={() => { setShowMore(false); onTill() }}
        iconPath={TILE_ICONS.till} label="Till" desc="Cash in / out" />
    ),
    // Event Calendar — GMs plan club events (type 'event' rows that also land
    // on the Marketing calendar). Role/override-driven via 'eventCalendar'
    // (seeded manager + admin in migration 230).
    onEventCalendar && (visibleTools || []).includes('eventCalendar') && (
      <SvgTileButton key="eventCalendar" href="#open/eventCalendar" onClick={() => { setShowMore(false); onEventCalendar() }}
        iconPath={TILE_ICONS.eventCalendar} label="Event Calendar" desc="Club events" />
    ),
  ].filter(Boolean)

  if (showMore) {
    return (
      <div className="tg-page w-full max-w-4xl mx-auto px-8">
        <button
          onClick={() => setShowMore(false)}
          className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border bg-surface text-text-muted hover:text-text-primary hover:border-text-muted transition-colors mb-4 mt-2"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3 h-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Portal
        </button>
        <h2 className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-4 shadow-sm">More</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">{moreCells}</div>
      </div>
    )
  }

  if (!tilesLoaded) return null

  // Custom role: render exactly the tiles an admin granted (visibleTools holds
  // the granted catalog keys from /me). The marketing add-on always surfaces
  // the Marketing Tracker tile regardless of the custom tile list.
  if (userRole === 'custom') {
    const granted = new Set(visibleTools || [])
    // Marketing Tracker rides on the effective capability (add-on OR a role
    // grant of marketing:tracker), computed in App via marketingAccess().
    // Forms, Quiz Funnels and Workflows & Scripts live in the Marketing
    // folder, which is shown whenever it has anything in it.
    const IN_MARKETING_FOLDER = new Set(['forms', 'quizzes', 'ghlScripts'])
    // Surface Reporting whenever any report is granted, even if the tile itself
    // wasn't explicitly checked — otherwise granted reports would be unreachable.
    const showReporting = granted.has('reporting') || (customReports && customReports.length > 0)
    // External app shortcuts pulled from tools.json so URLs stay in one place.
    const appTool = (id) => clubApps.find(t => t.id === id)
    const tile = (key) => {
      switch (key) {
        case 'grow': case 'abc': case 'paychex': case 'gmail': {
          const t = appTool(key)
          return t ? <ToolButton key={key} label={t.label} description={t.description} icon={t.icon} url={t.url} star={key === 'grow' || key === 'abc'} /> : null
        }
        case 'insights':
          return <ToolButton key={key} label="Insights" description="ABC" url="https://app.fitnessbi.com/signin" />
        case 'notifications':
          return <ToolButton key={key} label="Send Notifications" description="Member App" url="https://westcoaststrength.trainerize.com/app/login" />
        case 'drive':
          return onDrive && <SvgTileButton href="#open/drive" key={key} onClick={onDrive} iconPath={DRIVE_ICON} label="Shared Drive" desc="Documents" />
        case 'calendar':
          return onCalendar && <SvgTileButton href="#open/calendar" key={key} onClick={onCalendar} iconPath={TILE_ICONS.tours} label="Calendar" desc="Tours & Day Ones" badge={calendarBadge} />
        case 'leaderboard':
          return onLeaderboard && <SvgTileButton href="#open/leaderboard" key={key} onClick={onLeaderboard} iconPath={TILE_ICONS.leaderboard} label="Leaderboard" desc="Rankings" />
        case 'hr':
          return onHR && <SvgTileButton href="#open/hr" key={key} onClick={onHR} iconPath={TILE_ICONS.hr} label="HR Docs" desc="Documents" />
        case 'helpCenter':
          return onHelpCenter && <SvgTileButton href="#open/helpCenter" key={key} onClick={onHelpCenter} iconPath={TILE_ICONS.helpCenter} label="Help Center" desc="Guides" />
        case 'ordering':
          return <SvgTileButton key={key} onClick={() => setShowOrdering(true)} iconPath={TILE_ICONS.ordering} label="Ordering" desc="Vendors" />
        case 'ticketing':
          return onTicketsBoard && <SvgTileButton href="#open/ticketing" key={key} onClick={onTicketsBoard} iconPath={TILE_ICONS.tickets} label="Tickets" desc="Submit & Track" />
        case 'trainerAvail':
          return onTrainerAvail && <SvgTileButton href="#open/trainerAvail" key={key} onClick={onTrainerAvail} iconPath={TILE_ICONS.availability} label="D1 Availability" desc="Trainers" />
        case 'coaching':
          return onCoaching && <SvgTileButton href="#open/coaching" key={key} onClick={onCoaching} iconPath={TILE_ICONS.coaching} label="Coaching" desc="Clients & programs" />
        case 'training':
          return onTraining && <SvgTileButton href="#open/training" key={key} onClick={onTraining} iconPath={TILE_ICONS.training} label="Training" desc="Practice missions" />
        case 'reporting':
          return onReporting && <SvgTileButton key={key} href="#reporting" onClick={() => { window.location.hash = '#reporting'; onReporting() }} iconPath={TILE_ICONS.reporting} label="Reporting" desc="Reports" />
        case 'forms':
          return onForms && <SvgTileButton href="#open/forms" key={key} onClick={onForms} iconPath={TILE_ICONS.forms} label="Forms" desc="Signups" />
        case 'quizzes':
          return onQuizzes && <SvgTileButton href="#open/quizzes" key={key} onClick={onQuizzes} iconPath={TILE_ICONS.quizzes} label="Quiz Funnels" desc="Lead quizzes" />
        case 'groupX':
          return onGroupX && <SvgTileButton href="#open/groupX" key={key} onClick={onGroupX} iconPath={TILE_ICONS.groupX} label="Group X" desc="Classes" />
        case 'facility':
          return onFacility && <SvgTileButton href="#open/facility" key={key} onClick={onFacility} iconPath={TILE_ICONS.facility} label="Courts & Pool" desc="Schedules" />
        // The custom board is exactly the tiles an admin granted, so it is
        // short by construction and has no "More" drawer to nest Till in.
        case 'inventory':
          return onInventory && <SvgTileButton href="#open/inventory" key={key} onClick={onInventory} iconPath={TILE_ICONS.inventory} label="Inventory" desc="Stock & Costs" />
        case 'receipts':
          return onReceipts && <SvgTileButton href="#open/receipts" key={key} onClick={onReceipts} iconPath={TILE_ICONS.receipts} label="Receipts" desc="Receipt logbook" />
        case 'memos':
          return onMemos && <SvgTileButton href="#open/memos" key={key} onClick={onMemos} iconPath={TILE_ICONS.memos} label="Memos" desc="Monthly club memo" />
        case 'till':
          return onTill && <SvgTileButton href="#open/till" key={key} onClick={onTill} iconPath={TILE_ICONS.till} label="Till" desc="Cash in / out" />
        case 'ghlScripts':
          return onGhlScripts && <SvgTileButton href="#open/ghlScripts" key={key} onClick={onGhlScripts} iconPath={TILE_ICONS.ghlScripts} label="Workflows & Scripts (GHL)" desc="SMS & call scripts" />
        case 'nps':
          return onNps && <SvgTileButton href="#open/nps" key={key} onClick={onNps} iconPath={TILE_ICONS.nps} label="Feedback" desc="Member surveys" />
        case 'marketing':
          return <SvgTileButton key={key} onClick={() => setShowMarketing(true)} iconPath={TILE_ICONS.marketing} label="Marketing" desc="Tracker, workflows & more" />
        default:
          return null
      }
    }
    // Which catalog keys count as "Apps" — external services and file stores.
    // Everything else in the catalog is a Tool.
    const APP_KEYS = new Set(['grow', 'abc', 'paychex', 'gmail', 'insights', 'notifications'])
    if (!driveInTools) APP_KEYS.add('drive')
    const grantedKeys = PORTAL_TILE_CATALOG
      // Capability entries change what a tile can do; they have no tile of
      // their own to draw.
      .filter(t => !t.capability)
      .map(t => t.key)
      .filter(k => (k === 'reporting' ? showReporting : granted.has(k)))
      .filter(k => !omitted.has(k))
      .filter(k => !IN_MARKETING_FOLDER.has(k))
      .filter(k => (only === 'apps' ? APP_KEYS.has(k) : only === 'tools' ? !APP_KEYS.has(k) : true))
    const cells = grantedKeys.map(tile).filter(Boolean)
    // Projects rides on membership, not the tile grants, and this board has
    // no More drawer, so members get it here (on the Apps side).
    if (onProjects && only !== 'tools') {
      cells.push(<SvgTileButton key="projects" href="#open/projects" onClick={onProjects} iconPath={TILE_ICONS.projects} label="Projects" desc="Team tasks" />)
    }
    // A bookkeeper granted only the accounting capability still needs the tile.
    if (onReceipts && granted.has('receipts-accounting') && !granted.has('receipts') && only !== 'apps') {
      cells.push(tile('receipts'))
    }
    // The Marketing folder rides on its contents (capabilities and the
    // forms/quizzes/ghlScripts grants), not the custom tile list.
    if (marketingCells.length > 0 && only !== 'apps' && !omitted.has('marketing')) cells.push(tile('marketing'))
    return (
      <div className="tg-page w-full max-w-4xl mx-auto px-8 pt-4">
        <p className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-3 shadow-sm">
          {userName ? `${userName}'s Portal` : 'Portal'}
        </p>
        {cells.length === 0 ? (
          <p className="text-sm text-text-muted bg-surface/95 border border-border rounded-xl px-4 py-6 text-center">
            No tools have been assigned to your account yet. Contact an admin.
          </p>
        ) : (
          <div className="portal-tile-grid grid grid-cols-3 gap-5">{cells}</div>
        )}
      </div>
    )
  }

  // Labels that should be in Apps even if their section isn't "main".
  // Cancel is here because it is a link out to the cancellation service, not an
  // in-portal screen — it used to be pinned to Tools, and to Apps only in the
  // Press theme, which meant its home moved depending on the theme.
  const APP_LABELS = ['indeed', 'operandio', 'vistaprint', 'vista', 'cancel', 'cancel tool']
  // Labels that should be in Tools even if their section is "main". Empty
  // today; kept as the hook for pinning a "main" tile to the Tools board.
  const TOOL_LABELS = []

  const appTools = clubApps.filter(visibleApp)

  // Still needed by the VIP action button below. lib/apps handles Milwaukie's
  // app differences now, but the VIP survey is not an app — Milwaukie does not
  // run it — so this club check has to stay here.
  const isMilwaukie = (location || '').toLowerCase() === 'milwaukie'

  // All custom tiles, categorized
  const allCustom = [...mainTiles, ...topLevelTiles]
  // Cancel still renders first on the Apps board with a star, so it stays the
  // fastest thing to reach; this only identifies it for that ordering.
  const isCancel = (label) => ['cancel', 'cancel tool'].includes(label)
  const appCustomTiles = allCustom.filter(t => {
    const label = (t.label || '').toLowerCase()
    if (TOOL_LABELS.includes(label)) return false
    if (APP_LABELS.includes(label)) return true
    return t.section === 'main' // default: main section = apps
  })
  const toolCustomTiles = allCustom.filter(t => {
    const label = (t.label || '').toLowerCase()
    if (TOOL_LABELS.includes(label)) return true
    if (APP_LABELS.includes(label)) return false
    return t.section !== 'main' // default: non-main = tools
  })

  const rankings = leaderboardData?.rankings || []
  const userRank = leaderboardData?.user_rank
  const userPoints = leaderboardData?.user_points || 0
  const myEntry = userRank ? rankings.find(r => r.rank === userRank) : null
  const totalStaff = rankings.length
  const hideScoreCard = roleIdx >= ROLE_LEVELS.corporate

  return (
    <div className="w-full px-4 mx-auto">
      {/* Top banner row — Action buttons (Apps side) + Score Card (Tools side) */}
      {leaderboardData && !hideScoreCard && !only && (() => {
        const totalAtLocation = leaderboardData.total_staff || totalStaff
        const displayRank = userRank || totalAtLocation || '—'
        return (
          <>
            <div className="portal-section flex gap-10 mb-5">
              {/* Score Card — above Apps (left) */}
              <div className="w-1/2 rounded-[14px] bg-surface border border-border px-5 py-3 flex items-center gap-4">
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold text-text-primary">{userName}</span>
                  <span className="text-xs text-text-muted">·</span>
                  <span className="text-xs font-medium text-text-muted">{ordinal(displayRank)} Place</span>
                </div>
                <div className="h-5 w-px bg-border shrink-0" />
                <span className="text-xl font-black text-wcs-red shrink-0">{userPoints} <span className="text-xs font-semibold text-text-muted">pts</span></span>
                <div className="h-5 w-px bg-border shrink-0" />
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px]">
                    <strong className="text-blue-700">{myEntry?.memberships || 0}</strong>
                    <span className="text-blue-600">MS</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-50 border border-green-200 text-[11px]">
                    <strong className="text-green-700">{myEntry?.day_ones || 0}</strong>
                    <span className="text-green-600">D1</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-[11px]">
                    <strong className="text-purple-700">{myEntry?.same_day || 0}</strong>
                    <span className="text-purple-600">SD</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px]">
                    <strong className="text-amber-700">{myEntry?.vips || 0}</strong>
                    <span className="text-amber-600">VIP</span>
                  </span>
                </div>
                <button
                  onClick={() => setShowPointsInfo(true)}
                  className="text-[11px] text-text-muted hover:text-wcs-red transition-colors shrink-0 underline decoration-dotted"
                >
                  Learn More
                </button>
                <p className="ml-auto text-xs italic text-text-muted shrink-0 max-w-[140px] text-right leading-tight">{motivationalMsg}</p>
              </div>

              {/* Action Buttons — above Tools (right) */}
              <div className="w-1/2 flex gap-4">
                {tourUrl && (
                  <button
                    onClick={() => setActionPopup({ title: 'Book Gym Tour', url: tourUrl })}
                    className="group flex-1 flex items-center justify-center gap-3 rounded-[14px] bg-surface border border-border cursor-pointer transition-all duration-200 hover:-translate-y-[1px] hover:shadow-[0_8px_32px_rgba(0,0,0,0.12)] px-4"
                  >
                    <div className="flex items-center justify-center w-9 h-9 rounded-full bg-bg group-hover:bg-wcs-red/10 transition-all duration-200 shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5 text-wcs-red">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                      </svg>
                    </div>
                    <span className="text-sm font-semibold text-text-primary">Book Gym Tour</span>
                  </button>
                )}
                {dayoneUrl && (
                  <button
                    onClick={() => setActionPopup({ title: 'Book Day Ones', url: dayoneUrl })}
                    className="group flex-1 flex items-center justify-center gap-3 rounded-[14px] bg-surface border border-border cursor-pointer transition-all duration-200 hover:-translate-y-[1px] hover:shadow-[0_8px_32px_rgba(0,0,0,0.12)] px-4"
                  >
                    <div className="flex items-center justify-center w-9 h-9 rounded-full bg-bg group-hover:bg-wcs-red/10 transition-all duration-200 shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5 text-wcs-red">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                      </svg>
                    </div>
                    <span className="text-sm font-semibold text-text-primary">Book Day Ones</span>
                  </button>
                )}
                {vipUrl && !isMilwaukie && (
                  <button
                    onClick={() => setActionPopup({ title: 'Submit VIPs', url: vipUrl })}
                    className="group flex-1 flex items-center justify-center gap-3 rounded-[14px] bg-surface border border-border cursor-pointer transition-all duration-200 hover:-translate-y-[1px] hover:shadow-[0_8px_32px_rgba(0,0,0,0.12)] px-4"
                  >
                    <div className="flex items-center justify-center w-9 h-9 rounded-full bg-bg group-hover:bg-wcs-red/10 transition-all duration-200 shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-5 h-5 text-wcs-red">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                      </svg>
                    </div>
                    <span className="text-sm font-semibold text-text-primary">Submit VIPs</span>
                  </button>
                )}
              </div>
            </div>

            {/* Action Popup — embeds GHL booking widget / VIP survey in an iframe */}
            {actionPopup && (
              <ActionPopup
                title={actionPopup.title}
                url={actionPopup.url}
                onClose={() => setActionPopup(null)}
              />
            )}

            {/* Points Info Modal */}
            {showPointsInfo && (
              <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setShowPointsInfo(false)}>
                <div className="bg-surface rounded-2xl border border-border w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-text-primary">How Points Work</h3>
                    <button onClick={() => setShowPointsInfo(false)} className="text-text-muted hover:text-text-primary text-2xl leading-none">&times;</button>
                  </div>
                  <div className="space-y-4 text-sm text-text-secondary">
                    <div>
                      <h4 className="font-semibold text-text-primary mb-2">Earn Points</h4>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-50 border border-green-200 text-xs">
                            <strong className="text-green-700">10</strong> <span className="text-green-600">Day One Booked</span>
                          </span>
                          <span className="text-xs text-text-muted">Book a Day One session</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs">
                            <strong className="text-blue-700">5</strong> <span className="text-blue-600">Membership Sale</span>
                          </span>
                          <span className="text-xs text-text-muted">Close a membership</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 border border-purple-200 text-xs">
                            <strong className="text-purple-700">5</strong> <span className="text-purple-600">Same Day Sale</span>
                          </span>
                          <span className="text-xs text-text-muted">Bonus for closing same day</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs">
                            <strong className="text-amber-700">2</strong> <span className="text-amber-600">VIP</span>
                          </span>
                          <span className="text-xs text-text-muted">VIPs submitted</span>
                        </div>
                      </div>
                    </div>
                    <div>
                      <h4 className="font-semibold text-text-primary mb-1">Monthly Reset</h4>
                      <p>Points reset on the 1st of each month. Everyone starts fresh!</p>
                    </div>
                    <div>
                      <h4 className="font-semibold text-text-primary mb-1">Leaderboard</h4>
                      <p>Tap the <strong>Leaderboard</strong> tile to see how you rank against your club. Top 3 earn gold, silver, and bronze!</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )
      })()}

      <div className="portal-columns flex gap-10">
      {/* Apps — left side */}
      {showApps && (
      <div className="portal-section w-1/2">
        <p className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-3 shadow-sm">Apps</p>
        <div className="portal-tile-grid grid grid-cols-4 gap-4">
          {/* Cancel leads the Apps board. */}
          {appCustomTiles.filter(t => isCancel((t.label || '').toLowerCase())).map(tile => (
            <ToolButton key={'custom-' + tile.id} label={tile.label} description={tile.description || ''} url={tile.url} star />
          ))}
          {appTools.map((tool) => (
            <ToolButton key={tool.id} label={tool.label} description={tool.description} icon={tool.icon} url={tool.url} star={tool.id === 'grow' || tool.id === 'abc'} />
          ))}
          {/* Projects (team tasks): members only; App passes the handler only to them. */}
          {onProjects && <SvgTileButton href="#open/projects" onClick={onProjects} iconPath={TILE_ICONS.projects} label="Projects" desc="Team tasks" />}
          {/* Shared Drive — in-portal Drive browser (replaces the legacy static
              Google Drive link). It opens a portal view rather than an external
              service, so driveInTools moves it to the Tools board where it
              belongs; it stays here for the themes that keep one board. */}
          {onDrive && !driveInTools && <SvgTileButton href="#open/drive" onClick={onDrive} iconPath={DRIVE_ICON} label="Shared Drive" desc="Documents" />}
          {/* Insights (FitnessBI / ABC) — role/override-driven (seeded manager+ in migration 203) */}
          {(visibleTools || []).includes('insights') && (
            <ToolButton label="Insights" description="ABC" url="https://app.fitnessbi.com/signin" />
          )}
          {/* Send Notifications (Trainerize Member App) — role/override-driven (seeded manager+ in migration 203) */}
          {(visibleTools || []).includes('notifications') && (
            <ToolButton label="Send Notifications" description="Member App" url="https://westcoaststrength.trainerize.com/app/login" />
          )}
          {appCustomTiles.filter((tile) => {
            const tileLabel = (tile.label || '').toLowerCase()
            // Already rendered above with its star.
            if (isCancel(tileLabel)) return false
            // Indeed, Operandio, VistaPrint: manager+ only
            if (['indeed', 'operandio', 'vistaprint', 'vista'].includes(tileLabel) && roleIdx < ROLE_LEVELS.manager) return false
            return true
          }).map((tile) => (
            <ToolButton key={'main-' + tile.id} label={tile.label} description={tile.description || ''} emoji={tile.icon} url={tile.url} />
          ))}
        </div>
      </div>
      )}

      {/* Tools — right side, ordered */}
      {showTools && (
      <div className="portal-section w-1/2">
        <p className="inline-block bg-surface/95 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs font-semibold text-text-primary uppercase tracking-widest mb-3 shadow-sm">Tools</p>
        {groupedTools && (
          <div className="tools-view" role="group" aria-label="Arrange tools">
            {[['grouped', 'Grouped'], ['az', 'A–Z']].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={toolsView === v} className={toolsView === v ? 'is-on' : ''} onClick={() => chooseToolsView(v)}>{l}</button>
            ))}
          </div>
        )}
        <div className="portal-tile-grid grid grid-cols-4 gap-4" data-view={groupedTools ? toolsView : undefined}>
          {groupedTools && TOOL_GROUPS.map((g, i) => (
            <h3 key={g.title} className="portal-group-h" data-group={i + 1} hidden>{g.title}</h3>
          ))}
          {/* Cancel used to lead this board; it is an App now. */}
          {/* 2. Calendar (Tours + Day Ones combined) */}
          {onCalendar && !omitted.has('calendar') && <SvgTileButton href="#open/calendar" onClick={onCalendar} iconPath={TILE_ICONS.tours} label="Calendar" desc="Tours & Day Ones" badge={calendarBadge} star />}
          {/* 4. Leaderboard */}
          {onLeaderboard && !omitted.has('leaderboard') && <SvgTileButton href="#open/leaderboard" onClick={onLeaderboard} iconPath={TILE_ICONS.leaderboard} label="Leaderboard" desc="Rankings" />}
          {/* 4.5. Shared Drive, when it has been moved off the Apps board. */}
          {onDrive && driveInTools && <SvgTileButton href="#open/drive" onClick={onDrive} iconPath={DRIVE_ICON} label="Shared Drive" desc="Documents" />}
          {/* 4.6. HR Documents — manager+ only */}
          {onHR && roleIdx >= ROLE_LEVELS.manager && <SvgTileButton href="#open/hr" onClick={onHR} iconPath={TILE_ICONS.hr} label="HR Docs" desc="Documents" />}
          {/* 4.7. Help Center — all roles */}
          {onHelpCenter && <SvgTileButton href="#open/helpCenter" onClick={onHelpCenter} iconPath={TILE_ICONS.helpCenter} label="Help Center" desc="Guides" />}
          {/* 4.8. Ordering — role/override-driven (seeded lead+ in migration 203) */}
          {(visibleTools || []).includes('ordering') && <SvgTileButton onClick={() => setShowOrdering(true)} iconPath={TILE_ICONS.ordering} label="Ordering" desc="Vendors" />}
          {/* 4.9. Tickets (native module) — role/override-driven via 'ticketing' */}
          {onTicketsBoard && (visibleTools || []).includes('ticketing') && <SvgTileButton href="#open/ticketing" onClick={onTicketsBoard} iconPath={TILE_ICONS.tickets} label="Tickets" desc="Submit & Track" live={live?.tickets} />}
          {/* (Day One Tracking merged into Calendar) */}
          {/* 6. Trainer Availability — role/override-driven (seeded manager+ in migration 086) */}
          {onTrainerAvail && (visibleTools || []).includes('trainerAvail') && <SvgTileButton href="#open/trainerAvail" onClick={onTrainerAvail} iconPath={TILE_ICONS.availability} label="D1 Availability" desc="Trainers" />}
          {/* 6.1. Coaching — trainers' clients and programs. Role/override-driven
              via 'coaching' (seeded trainer+ in migration 240); the API gates
              on the same key and scopes every client to the caller. */}
          {onCoaching && (visibleTools || []).includes('coaching') && <SvgTileButton href="#open/coaching" onClick={onCoaching} iconPath={TILE_ICONS.coaching} label="Coaching" desc="Clients & programs" />}
          {/* 6.15. Training: practice missions for every role (seeded in migration 284). */}
          {onTraining && (visibleTools || []).includes('training') && <SvgTileButton href="#open/training" onClick={onTraining} iconPath={TILE_ICONS.training} label="Training" desc="Practice missions" />}
          {/* 6.2. Workflows & Scripts (GHL) moved INSIDE the Marketing folder. */}
          {/* 6.4. Group X — role/override-driven via 'groupX' (seeded for every
              built-in role in migration 174). What the tile can DO inside is
              gated separately by groupX:schedule-edit / groupX:attendance. */}
          {onGroupX && (visibleTools || []).includes('groupX') && <SvgTileButton href="#open/groupX" onClick={onGroupX} iconPath={TILE_ICONS.groupX} label="Group X" desc="Classes" />}
          {/* 6.45. Courts & Pool -- role/override-driven via 'facility' (seeded
              for every built-in role in migration 176). Editing is gated
              separately by facility:schedule-edit, exactly as Group X. The
              server also strips 'facility' when none of the caller's clubs has
              courts or a pool (auth lib/featureGatedTiles), so a Eugene-only
              member never gets a tile onto an empty screen. */}
          {onFacility && (visibleTools || []).includes('facility') && <SvgTileButton href="#open/facility" onClick={onFacility} iconPath={TILE_ICONS.facility} label="Courts & Pool" desc="Schedules" />}
          {/* 6.5. Marketing — a folder now, not a single tool. Campaigns, Ads
              Manager and Forms all sit behind it, the same way Ordering holds
              the vendor links.

              THE TILE FOLLOWS ITS CONTENTS, not the tracker alone: somebody
              granted the 'forms' tile without any marketing capability still
              has to be able to reach Forms, and hiding the folder on them would
              have quietly removed access they already had. */}
          {marketingCells.length > 0 && <SvgTileButton onClick={() => setShowMarketing(true)} iconPath={TILE_ICONS.marketing} label="Marketing" desc="Tracker, workflows & more" />}
          {/* 6.6. Inventory — role/override-driven (seeded lead+ in migration 203).
              Sales/margin stay manager+ inside the view and on the API. */}
          {onInventory && (visibleTools || []).includes('inventory') && <SvgTileButton href="#open/inventory" onClick={onInventory} iconPath={TILE_ICONS.inventory} label="Inventory" desc="Stock & Costs" />}
          {/* 6.7. Receipts — the receipt logbook. 'receipts' (seeded lead+ in
              migration 287) or the bookkeeping-only 'receipts-accounting'. */}
          {onReceipts && <SvgTileButton href="#open/receipts" onClick={onReceipts} iconPath={TILE_ICONS.receipts} label="Receipts" desc="Receipt logbook" live={live?.receipts} />}
          {/* Ads Manager and Forms moved INSIDE the Marketing folder above.
              Feedback moved into the Admin panel — it is survey setup, which is
              configuration, and it was the only admin-shaped thing left sitting
              on the staff board. */}
          {/* 6.9. Analytics — manager+ (managers scoped to their assigned clubs;
              corporate+ see all). Deliberately outside the roles grid so it can never be
              granted below that tier. */}
          {/* 7-9. Reporting, Tickets + remaining custom tiles
              (Marketing now lives inside Reporting — no standalone tile) */}
          {toolCustomTiles.filter((tile) => {
            const tileLabel = (tile.label || '').toLowerCase()
            // Skip Cancel — already rendered above
            if (['cancel', 'cancel tool'].includes(tileLabel)) return false
            // Reporting honors its per-role Tool Visibility toggle. team_member is
            // hidden outright; for every other role, hide it whenever the role's
            // visible_tools is configured but does not include this tile's key.
            // This makes the Admin > Roles toggle authoritative even in the edge
            // case where the role has no other custom-tile keys (which otherwise
            // trips the "show all tiles" fallback in visibleCustomTiles).
            if (tileLabel === 'reporting') {
              if (omitted.has('reporting')) return false
              if (roleIdx === ROLE_LEVELS.team_member) return false
              if (visibleTools && visibleTools.length > 0 && !visibleTools.includes('tile:' + tile.id)) return false
            }
            // Marketing moved into Reporting — hide the standalone tile everywhere
            if (tileLabel === 'marketing') return false
            // Tickets: now a built-in tile — skip custom tile version
            if (tileLabel === 'tickets') return false
            // Indeed, Operandio, VistaPrint: manager+ only
            if (['indeed', 'operandio', 'vistaprint', 'vista'].includes(tileLabel) && roleIdx < ROLE_LEVELS.manager) return false
            return true
          }).sort((a, b) => {
            // Order: reporting, tickets, then everything else
            const order = { reporting: 0, tickets: 1 }
            const aOrder = order[(a.label || '').toLowerCase()] ?? 99
            const bOrder = order[(b.label || '').toLowerCase()] ?? 99
            return aOrder - bOrder
          }).map((tile) => {
            const hasChildren = customTiles.some(t => t.parent_id === tile.id)
            const isGroup = hasChildren || !tile.url

            if (isGroup) {
              const tileLabel = (tile.label || '').toLowerCase()
              const handleClick = (tileLabel === 'reporting' && onReporting)
                ? onReporting
                : () => setActiveGroup(tile)

              const iconKey = (tile.label || '').toLowerCase()
              const iconPath = TILE_ICONS[iconKey] || TILE_ICONS.reporting
              return (
                <SvgTileButton
                  key={'custom-' + tile.id}
                  href={tileLabel === 'reporting' && onReporting ? '#reporting' : undefined}
                  onClick={handleClick}
                  iconPath={iconPath}
                  label={tile.label}
                  desc={tile.description || ''}
                />
              )
            }

            return (
              <ToolButton key={'custom-' + tile.id} label={tile.label} description={tile.description || ''} emoji={tile.icon} url={tile.url} />
            )
          })}
          {/* More — the drawer for tools that do not warrant a board slot.
              Its contents are the moreCells list above; it hides itself
              entirely when the user can see none of them. `last` keeps it at
              the end of the board under the Press theme's alphabetical sort. */}
          {/* The WCS theme lists every tool on the board itself; the page
              scrolls instead of hiding the rest behind More. */}
          {theme === 'wcs' && moreCells}
          {theme !== 'wcs' && moreCells.length > 0 && (
            <SvgTileButton onClick={() => setShowMore(true)} iconPath={TILE_ICONS.more}
              label="More" desc={moreCells.length === 1 ? '1 more tool' : `${moreCells.length} more tools`} last />
          )}
        </div>
      </div>
      )}
      </div>
    </div>
  )
}
