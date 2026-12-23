import React, { useState } from 'react';
import { AlertTriangle, Bell, Check, CheckCheck, Clock } from 'lucide-react';
import type { HaulEState, LowStockThresholds } from '../domain/types';

interface NotificationsViewProps {
  state: HaulEState;
  onMarkRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onUpdateAlertSettings: (thresholds: LowStockThresholds, expiryWarningDays: number) => void;
  onGoToKitchen: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  state,
  onMarkRead,
  onMarkAllRead,
  onUpdateAlertSettings,
  onGoToKitchen,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [gThreshold, setGThreshold] = useState(String(state.preferences.lowStockThresholds.g));
  const [mlThreshold, setMlThreshold] = useState(String(state.preferences.lowStockThresholds.ml));
  const [countThreshold, setCountThreshold] = useState(
    String(state.preferences.lowStockThresholds.count),
  );
  const [warningDays, setWarningDays] = useState(String(state.preferences.expiryWarningDays));
  const [savedBanner, setSavedBanner] = useState(false);

  const visible = state.notifications.filter((n) => (filter === 'unread' ? !n.read : true));
  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();
    const g = Math.max(0, Number(gThreshold) || 0);
    const ml = Math.max(0, Number(mlThreshold) || 0);
    const count = Math.max(0, Number(countThreshold) || 0);
    const days = Math.max(0, Number(warningDays) || 0);
    onUpdateAlertSettings({ g, ml, count }, days);
    setSavedBanner(true);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DBD0] pb-5">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1A2820]">Notifications</h2>
          <p className="mt-1 text-sm text-[#55645A]">
            In-app alerts only. Background push notifications, email, and SMS delivery are not
            connected in this milestone.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-xl border border-[#E2DBD0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap shrink-0"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read ({unreadCount})
          </button>
        )}
      </div>

      {/* Configurable Thresholds */}
      <form
        onSubmit={handleSaveThresholds}
        className="rounded-2xl border border-[#E2DBD0] bg-white p-5 space-y-4"
      >
        <div>
          <h3 className="font-display text-base font-semibold text-[#1A2820]">
            Alert Thresholds
          </h3>
          <p className="text-xs text-[#55645A]">
            Alerts recompute automatically after purchases, cooking, corrections, and undo. Expiry
            reminders reflect user-entered labels and are not guarantees that food is safe.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-[#1A2820] mb-1">
              Low-stock mass (g)
            </span>
            <input
              type="number"
              min={0}
              value={gThreshold}
              onChange={(e) => {
                setGThreshold(e.target.value);
                setSavedBanner(false);
              }}
              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#1A2820] mb-1">
              Low-stock volume (ml)
            </span>
            <input
              type="number"
              min={0}
              value={mlThreshold}
              onChange={(e) => {
                setMlThreshold(e.target.value);
                setSavedBanner(false);
              }}
              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#1A2820] mb-1">
              Low-stock count
            </span>
            <input
              type="number"
              min={0}
              value={countThreshold}
              onChange={(e) => {
                setCountThreshold(e.target.value);
                setSavedBanner(false);
              }}
              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-[#1A2820] mb-1">
              Expiry window (days)
            </span>
            <input
              type="number"
              min={0}
              value={warningDays}
              onChange={(e) => {
                setWarningDays(e.target.value);
                setSavedBanner(false);
              }}
              className="w-full rounded-lg border border-[#E2DBD0] bg-[#FAF7F2] px-3 py-2 text-xs font-mono tabular-nums focus:border-[#1E4431] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-[#1E4431]">
            {savedBanner ? 'Thresholds updated and alerts recomputed.' : ''}
          </span>
          <button
            type="submit"
            className="rounded-lg bg-[#1E4431] px-4 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#143022]"
          >
            Update Thresholds
          </button>
        </div>
      </form>

      {/* Filter */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            filter === 'all'
              ? 'bg-[#1E4431] text-[#FAF7F2]'
              : 'border border-[#E2DBD0] bg-white text-[#55645A]'
          }`}
        >
          Active ({state.notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
            filter === 'unread'
              ? 'bg-[#1E4431] text-[#FAF7F2]'
              : 'border border-[#E2DBD0] bg-white text-[#55645A]'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {/* Alert List */}
      {visible.length === 0 ? (
        <div className="rounded-2xl border border-[#E2DBD0] bg-white p-8 text-center space-y-2">
          <Bell className="mx-auto h-6 w-6 text-[#55645A]" />
          <p className="text-sm font-medium text-[#1A2820]">No active alerts in this view</p>
          <p className="text-xs text-[#55645A]">
            Low-stock and label-expiry alerts appear here automatically when triggered by kitchen
            activity.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((notif) => (
            <div
              key={notif.id}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                notif.read
                  ? 'border-[#E2DBD0] bg-white'
                  : 'border-[#C86432]/45 bg-[#F9EDE6]/55'
              }`}
            >
              <div className="flex items-start gap-3">
                {notif.kind === 'expired' ? (
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[#9A3D12]" />
                ) : notif.kind === 'expiring_soon' ? (
                  <Clock className="h-4 w-4 mt-0.5 shrink-0 text-[#9A3D12]" />
                ) : (
                  <Bell className="h-4 w-4 mt-0.5 shrink-0 text-[#1E4431]" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-[#1A2820]">{notif.title}</h4>
                    <span className="text-[11px] text-[#55645A]">
                      · {notif.read ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <p className="text-xs text-[#55645A] mt-0.5">{notif.message}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onGoToKitchen}
                  className="rounded-lg border border-[#E2DBD0] bg-white px-3 py-1.5 text-xs font-medium text-[#1A2820] hover:bg-[#F3EDE2] whitespace-nowrap"
                >
                  Review in Kitchen
                </button>
                {!notif.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(notif.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1E4431] px-3 py-1.5 text-xs font-medium text-[#FAF7F2] hover:bg-[#143022] whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
