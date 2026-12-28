export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-surface-subtle rounded-2xl ${className}`}
      aria-hidden="true"
    />
  );
}

export function HomePageSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-10">
      <div className="space-y-2">
        <Skeleton className="h-3 w-48" />
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="ios-card-lg overflow-hidden grid sm:grid-cols-12 items-stretch">
        <div className="sm:col-span-5">
          <Skeleton className="aspect-[16/10] sm:aspect-[4/3] w-full rounded-none" />
        </div>
        <div className="sm:col-span-7 p-4 sm:p-6 lg:p-8 flex flex-col justify-center space-y-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-40" />
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="ios-card overflow-hidden">
            <Skeleton className="aspect-[4/3] w-full rounded-none" />
            <div className="p-3 sm:p-4 space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
