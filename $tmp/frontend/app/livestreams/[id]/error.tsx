"use client";

// Route-level safety net for /livestreams/[id]. If anything in the client
// runtime throws while rendering the room (stale build chunk, bad payload
// shape, unexpected player state), the viewer gets a light fallback with a
// retry instead of Next.js' default crash screen.

import Link from "next/link";
import { ErrorState } from "../../../components/ui";

export default function LivestreamRoomError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <ErrorState
        message="Phòng livestream gặp sự cố khi tải. Vui lòng thử lại."
        onRetry={reset}
      />
      <div className="mt-4 text-center">
        <Link
          href="/livestreams"
          className="text-sm text-zinc-500 underline hover:text-zinc-900"
        >
          Quay lại danh sách livestream
        </Link>
      </div>
    </div>
  );
}
