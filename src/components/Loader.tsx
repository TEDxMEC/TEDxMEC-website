export default function Loader({ label }: { label: string }) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center gap-4 text-[14px] text-fg-light"
      role="status"
    >
      <span
        aria-hidden="true"
        className="size-7 animate-spin rounded-full border-2 border-line-strong border-t-tedx [animation-duration:0.8s]"
      />
      <span className="relative whitespace-nowrap">
        {label}
        <span aria-hidden="true" className="absolute left-full animate-dots">
          ...
        </span>
      </span>
    </div>
  );
}
