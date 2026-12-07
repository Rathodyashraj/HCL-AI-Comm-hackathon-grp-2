import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getNotifications, markAllRead, markRead } from '../../api/notifications.js';
import { formatDateTime } from '../../utils/formatDate.js';

const POLL_MS = 60000;

export default function NotificationBell() {
  const navigate = useNavigate();
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);

  const refresh = useCallback(() => {
    getNotifications({ size: 10 })
      .then(setData)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => wrapper.current && !wrapper.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function openItem(item) {
    setOpen(false);
    if (!item.read) await markRead(item.id).catch(() => {});
    refresh();
    if (item.link) navigate(item.link);
  }

  async function readAll() {
    await markAllRead().catch(() => {});
    refresh();
  }

  const count = data.unreadCount;
  return (
    <div className="relative" ref={wrapper}>
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          if (!open) refresh();
        }}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            {count > 0 && (
              <button
                type="button"
                onClick={readAll}
                className="text-xs font-medium text-indigo-700 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {data.items.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-slate-500">
                No notifications yet.
              </li>
            )}
            {data.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => openItem(item)}
                  className={`block w-full px-4 py-3 text-left text-sm hover:bg-slate-50 focus:bg-slate-50 focus:outline-none ${
                    item.read ? 'text-slate-600' : 'bg-indigo-50/50 font-medium text-slate-900'
                  }`}
                >
                  {!item.read && <span className="sr-only">Unread: </span>}
                  {item.message}
                  <span className="mt-1 block text-xs font-normal text-slate-500">
                    {formatDateTime(item.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
