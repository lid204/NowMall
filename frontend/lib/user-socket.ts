"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL, type NotificationType } from "./api";
import { authStorage } from "./auth-storage";
import { useAuth } from "./auth-context";

interface EventsFromServer {
  "notification:new": (event: NotificationNewEvent) => void;
  "order:updated": (event: OrderUpdatedEvent) => void;
  "events:error": (event: { code: string; message: string }) => void;
}

type EventsToServer = Record<string, never>;
export type UserSocket = Socket<EventsFromServer, EventsToServer>;

export interface NotificationNewEvent {
  notificationId: string;
  notificationType: NotificationType;
  link: string;
  occurredAt: string;
}

export interface OrderUpdatedEvent {
  orderId: string;
  status: "ARRIVED" | "DELIVERED";
  occurredAt: string;
}

/** Authenticated Socket.IO connection for the backend /events namespace. */
export function createUserSocket(): UserSocket {
  const origin = new URL(API_URL).origin;
  return io(`${origin}/events`, {
    auth: (cb) => {
      cb({ token: authStorage.getAccessToken() ?? "" });
    },
    transports: ["websocket", "polling"],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 1000,
  });
}

/**
 * Owns the one /events connection for the signed-in user. `Providers` mounts
 * this provider once so pages subscribe to the shared socket instead of
 * opening their own connections.
 */
const UserSocketContext = createContext<UserSocket | null>(null);

export function UserSocketProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const [socket, setSocket] = useState<UserSocket | null>(null);

  useEffect(() => {
    if (loading || userId == null) {
      setSocket(null);
      return undefined;
    }

    const connection = createUserSocket();
    setSocket(connection);
    connection.connect();

    return () => {
      setSocket((current) => (current === connection ? null : current));
      connection.disconnect();
    };
  }, [loading, userId]);

  return createElement(UserSocketContext.Provider, { value: socket }, children);
}

export function useUserSocket(): UserSocket | null {
  return useContext(UserSocketContext);
}
