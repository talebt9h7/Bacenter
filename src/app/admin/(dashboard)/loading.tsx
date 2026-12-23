/** Shown the moment a section is opened, while its figures are read from the database. */
export default function AdminLoading() {
  return <main className="admin-page admin-skeleton" aria-busy="true">
    <div className="sk sk-title" /><div className="sk sk-line" />
    <div className="sk-row">{[0, 1, 2, 3].map(i => <div key={i} className="sk sk-stat" />)}</div>
    <div className="sk sk-panel" />
  </main>;
}
