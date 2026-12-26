import React from 'react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="ios-card-lg p-10 sm:p-14 text-center space-y-4 max-w-xl mx-auto">
      {icon && (
        <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center mx-auto">
          {icon}
        </div>
      )}
      <h2 className="text-xl sm:text-2xl font-bold text-ink">{title}</h2>
      <p className="text-sm text-ink-muted leading-relaxed max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && actionTo && (
        <div className="pt-2">
          <Link
            to={actionTo}
            className="ios-tap inline-flex items-center justify-center min-h-[44px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-medium"
          >
            {actionLabel}
          </Link>
        </div>
      )}
      {actionLabel && onAction && !actionTo && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onAction}
            className="ios-tap inline-flex items-center justify-center min-h-[44px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-medium cursor-pointer"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
