export function AccountsUnavailable({ feature }: { feature: string }) {
  return (
    <div
      role="status"
      className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"
    >
      <p className="font-medium">{feature} unavailable right now</p>
      <p className="mt-1">
        Our accounts service is down. The map, search, trip planning and your
        saved stations still work without signing in.
      </p>
    </div>
  );
}
