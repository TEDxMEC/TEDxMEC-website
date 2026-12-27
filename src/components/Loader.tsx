export default function Loader({ label }: { label: string }) {
  return (
    <div className="loader" role="status">
      <span aria-hidden="true" className="loader-spinner" />
      <span className="loader-text">
        {label}
        <span aria-hidden="true" className="loader-dots">
          ...
        </span>
      </span>
    </div>
  );
}
