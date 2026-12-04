export default function OfficialPicker({
  officials, value, onChange, editingName, loading, error, onRetry, className, labelClassName,
}) {
  let placeholder = "Select official";
  if (loading) placeholder = "Loading officials…";
  else if (error) placeholder = "Unable to load officials";
  else if (!officials.length) placeholder = "No eligible officials available";

  return (
    <div className={className}>
      <label className={labelClassName}>
        <span className="text-sm font-semibold">Barangay official <span aria-hidden="true" className="text-danger">*</span></span>
        <select
          required
          value={value}
          aria-busy={loading}
          disabled={editingName !== undefined || loading || Boolean(error) || officials.length === 0}
          onChange={(event) => onChange(event.target.value)}
          className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary disabled:opacity-60"
        >
          {editingName !== undefined ? <option value={value}>{editingName}</option> : (
            <>
              <option value="">{placeholder}</option>
              {officials.map((official) => <option key={official.id} value={official.id}>{official.full_name}</option>)}
            </>
          )}
        </select>
      </label>
      {error && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span role="alert" className="text-sm text-danger">{error}</span>
          <button type="button" onClick={onRetry} className="admin-button admin-button-secondary">Retry</button>
        </div>
      )}
    </div>
  );
}
