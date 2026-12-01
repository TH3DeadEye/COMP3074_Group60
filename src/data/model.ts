export type PickupStatus = 'scheduled' | 'in_progress' | 'completed' | 'missed' | 'cancelled';
export type JobType = 'SWAP' | 'DROP' | 'COLLECT';

export type LatLng = { latitude: number; longitude: number };

export type HistoryEntry = { title: string; meta: string };

export type Pickup = {
  id: string;
  /** Short reference shown in the UI ("P-1042"). The id above is a long database key. */
  code: string;
  stop: number;
  customer: string;
  address: string;
  city: string;
  window: string;
  job: JobType;
  material: string;
  note?: string;
  status: PickupStatus;
  history: HistoryEntry[];
  /** Where the stop is. Undefined if dispatch didn't give coordinates; the map then skips the marker. */
  coords?: LatLng;
};

// What the screens show about the signed-in driver. Name comes from the account, the rest from
// the driver's Firestore document.
export type DriverInfo = {
  name: string;
  initials: string;
  truck: string;
  truckType: string;
  shift: string;
  date: string;
};

// One status change a driver made. It is kept in the offline queue until the server has it.
export type StatusUpdate = {
  /** Becomes the audit-log event's document ID, so sending the same update twice can't log it twice. */
  id: string;
  pickupId: string;
  date: string;
  /** The status the pickup had just before this change. Missing on updates queued by older builds. */
  from?: PickupStatus;
  status: PickupStatus;
  detail?: string;
  /** When the driver made the change, on their phone (ms). */
  clientAt: number;
};

export const statusTitle: Record<PickupStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  missed: 'Missed',
  cancelled: 'Cancelled',
};

export function historyTitle(status: PickupStatus, detail?: string | null) {
  return detail ? `${statusTitle[status]} · ${detail}` : statusTitle[status];
}

/** Minutes after midnight that a window such as "08:00 – 09:00" opens, or Infinity if it can't be read. */
export function windowStart(window: string): number {
  const m = /(\d{1,2}):(\d{2})/.exec(window);
  return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity;
}

/** Orders pickups by when their window opens, then by stop number. */
export function byWindow(a: { window: string; stop: number }, b: { window: string; stop: number }) {
  const diff = windowStart(a.window) - windowStart(b.window);
  return diff === 0 || Number.isNaN(diff) ? a.stop - b.stop : diff;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "14:05" */
export function timeLabel(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "2026-11-16", in the phone's local time. This is the day a driver's pickups are filed under. */
export function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon, Nov 16" */
export function dateLabel(d = new Date()) {
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
