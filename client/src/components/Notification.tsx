'use client'

import { useCallback, useSyncExternalStore } from 'react'

export type NotificationType = 'success' | 'error' | 'warning' | 'info'

export interface Notification {
  id: string
  message: string
  type: NotificationType
  duration?: number
}

let notificationIdCounter = 0
let notificationListeners: Array<() => void> = []
let currentNotifications: Notification[] = []
const emptySnapshot: Notification[] = []
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const remainingDurations = new Map<string, number>()
const timerStartedAt = new Map<string, number>()

const notifyListeners = () => {
  notificationListeners.forEach((listener) => listener())
}

const scheduleAutoDismiss = (id: string, ms: number) => {
  if (ms <= 0) return
  const existing = timers.get(id)
  if (existing) clearTimeout(existing)

  remainingDurations.set(id, ms)
  timerStartedAt.set(id, Date.now())

  const handle = setTimeout(() => {
    timers.delete(id)
    remainingDurations.delete(id)
    timerStartedAt.delete(id)
    currentNotifications = currentNotifications.filter((n) => n.id !== id)
    notifyListeners()
  }, ms)

  timers.set(id, handle)
}

export const pauseNotification = (id: string) => {
  const handle = timers.get(id)
  if (!handle) return
  clearTimeout(handle)
  timers.delete(id)
  const started = timerStartedAt.get(id) ?? Date.now()
  const prevRemaining = remainingDurations.get(id) ?? 0
  const nextRemaining = Math.max(1500, prevRemaining - (Date.now() - started))
  remainingDurations.set(id, nextRemaining)
}

export const resumeNotification = (id: string) => {
  if (timers.has(id)) return
  const remaining = remainingDurations.get(id)
  if (remaining && remaining > 0) {
    scheduleAutoDismiss(id, remaining)
  }
}

export const showNotification = (
  message: string,
  type: NotificationType = 'info',
  duration = 5000,
) => {
  const id = `notification-${++notificationIdCounter}`
  const notification: Notification = { id, message, type, duration }

  currentNotifications = [...currentNotifications, notification]
  notifyListeners()

  if (duration > 0) {
    scheduleAutoDismiss(id, duration)
  }
}

export const removeNotification = (id: string) => {
  const handle = timers.get(id)
  if (handle) clearTimeout(handle)
  timers.delete(id)
  remainingDurations.delete(id)
  timerStartedAt.delete(id)
  currentNotifications = currentNotifications.filter((n) => n.id !== id)
  notifyListeners()
}

const subscribe = (listener: () => void) => {
  notificationListeners = [...notificationListeners, listener]
  return () => {
    notificationListeners = notificationListeners.filter((l) => l !== listener)
  }
}

const getSnapshot = () => currentNotifications
const getServerSnapshot = () => emptySnapshot

export const useNotifications = () => {
  const notifications = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const show = useCallback((message: string, type?: NotificationType, duration?: number) => {
    showNotification(message, type, duration)
  }, [])

  const remove = useCallback((id: string) => {
    removeNotification(id)
  }, [])

  return { notifications, showNotification: show, removeNotification: remove }
}

export default function NotificationContainer() {
  const { notifications, removeNotification: remove } = useNotifications()

  if (notifications.length === 0) return null

  return (
    <div
      role="region"
      aria-label="Notifications"
      className="fixed top-4 right-4 z-50 max-w-md space-y-2"
    >
      {notifications.map((notification) => {
        const getStyles = () => {
          switch (notification.type) {
            case 'success':
              return 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100'
            case 'error':
              return 'border-red-500 bg-red-50 text-red-900 dark:bg-red-950/90 dark:text-red-100'
            case 'warning':
              return 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/90 dark:text-amber-100'
            default:
              return 'border-blue-500 bg-blue-50 text-blue-900 dark:bg-blue-950/90 dark:text-blue-100'
          }
        }

        const getIcon = () => {
          switch (notification.type) {
            case 'success':
              return (
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )
            case 'error':
              return (
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )
            case 'warning':
              return (
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              )
            default:
              return (
                <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )
          }
        }

        const isError = notification.type === 'error'

        return (
          <div
            key={notification.id}
            role={isError ? 'alert' : 'status'}
            aria-live={isError ? 'assertive' : 'polite'}
            onMouseEnter={() => pauseNotification(notification.id)}
            onMouseLeave={() => resumeNotification(notification.id)}
            onFocusCapture={() => pauseNotification(notification.id)}
            onBlurCapture={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                resumeNotification(notification.id)
              }
            }}
            className={`${getStyles()} flex items-start rounded-lg border-l-4 p-4 shadow-lg backdrop-blur-xs transition-all duration-300 motion-reduce:transition-none`}
          >
            <div className="mr-3 shrink-0">{getIcon()}</div>
            <div className="flex-1">
              <p className="text-sm font-medium">{notification.message}</p>
            </div>
            <button
              type="button"
              aria-label="Close notification"
              onClick={() => remove(notification.id)}
              className="ml-3 shrink-0 rounded p-0.5 text-current/70 transition-colors hover:text-current focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )
      })}
    </div>
  )
}
