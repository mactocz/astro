import { CircleAlert } from "lucide-react";

interface ServerErrorProps {
  message?: string | null;
}

export function ServerError({ message }: ServerErrorProps) {
  if (!message) return null;

  return (
    <p
      role="alert"
      className="border-destructive/30 bg-destructive-surface text-destructive flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
    >
      <CircleAlert className="size-4 shrink-0" />
      {message}
    </p>
  );
}
