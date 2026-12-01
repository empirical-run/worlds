import type { ReactNode } from "react";

export function HoverCard({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={className ? `hover-card ${className}` : "hover-card"} id={id} role="tooltip">
      <strong className="hover-card-title">{title}</strong>
      {children}
    </span>
  );
}
