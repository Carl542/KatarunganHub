export default function OfficialPicker({ officials, value, onChange, editingName, loading, error }) {
  return (
    <>
      <select
        required
        value={value}
        disabled={editingName !== undefined || loading || Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
        className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary disabled:opacity-60"
      >
        {editingName !== undefined ? <option value={value}>{editingName}</option> : (
          <>
            <option value="">{loading ? "Loading officials…" : officials.length ? "Select official" : "No eligible officials available"}</option>
            {officials.map((official) => <option key={official.id} value={official.id}>{official.full_name}</option>)}
          </>
        )}
      </select>
      {error && <span role="alert" className="text-sm text-danger">{error}</span>}
    </>
  );
}
