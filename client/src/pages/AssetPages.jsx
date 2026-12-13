import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, ClipboardList, Laptop, Pencil, Plus, Wrench } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Button, Card, EmptyState, ErrorState, Field, LoadingState, Modal, PageHeader, formatDate } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import api, { getErrorMessage } from "../services/api";

const assetTypes = ["Laptop", "Desktop", "Monitor", "Printer", "Network device", "Software license", "Other"];
const assetStatuses = ["Available", "Assigned", "In Maintenance", "Retired", "Lost"];
const blankAsset = {
  assetTag: "",
  name: "",
  assetType: "Laptop",
  category: "",
  serialNumber: "",
  manufacturer: "",
  model: "",
  purchaseDate: "",
  warrantyExpiration: "",
  status: "Available",
};

function dateInputValue(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function AssetStatus({ status }) {
  const styles = {
    Available: "bg-emerald-50 text-emerald-700",
    Assigned: "bg-blue-50 text-blue-700",
    "In Maintenance": "bg-amber-50 text-amber-800",
    Retired: "bg-slate-100 text-slate-600",
    Lost: "bg-red-50 text-red-700",
  };
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${styles[status] || styles.Available}`}>{status}</span>;
}

function AssetForm({ initial = blankAsset, editing = false, saving = false, onSubmit }) {
  const submit = (event) => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    form.purchaseDate = form.purchaseDate || null;
    form.warrantyExpiration = form.warrantyExpiration || null;
    onSubmit(form);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Asset tag" name="assetTag" defaultValue={initial.assetTag || ""} maxLength={40} placeholder="FT-LT-0042" required />
        <Field label="Asset name" name="name" defaultValue={initial.name || ""} maxLength={120} required />
        <Field as="select" label="Asset type" name="assetType" defaultValue={initial.assetType || "Laptop"} required>
          {assetTypes.map((type) => <option key={type} value={type}>{type}</option>)}
        </Field>
        <Field label="Category" name="category" defaultValue={initial.category || ""} maxLength={80} placeholder="e.g. End-user hardware" required />
        <Field label="Serial number" name="serialNumber" defaultValue={initial.serialNumber || ""} maxLength={100} />
        <Field label="Manufacturer" name="manufacturer" defaultValue={initial.manufacturer || ""} maxLength={100} />
        <Field label="Model" name="model" defaultValue={initial.model || ""} maxLength={100} />
        <Field type="date" label="Purchase date" name="purchaseDate" defaultValue={dateInputValue(initial.purchaseDate)} />
        <Field type="date" label="Warranty expiration" name="warrantyExpiration" defaultValue={dateInputValue(initial.warrantyExpiration)} />
        {editing && (
          <Field as="select" label="Status" name="status" defaultValue={initial.status || "Available"}>
            {assetStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </Field>
        )}
      </div>
      {editing && initial.assignedUser && initial.status === "Assigned" && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
          This asset is assigned to {initial.assignedUser.name}. Unassign it before changing its assigned status.
        </p>
      )}
      <div className="flex justify-end border-t border-slate-100 pt-4">
        <Button type="submit" loading={saving} disabled={saving}>{editing ? "Save asset" : "Create asset"}</Button>
      </div>
    </form>
  );
}

function AssetCard({ asset, canManage, onEdit }) {
  return (
    <Card className="p-5">
      <Link to={`/assets/${asset._id}`} className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-700"><Laptop className="h-5 w-5" /></span>
          <AssetStatus status={asset.status} />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{asset.assetTag}</p>
        <h2 className="mt-1 truncate text-base font-semibold text-navy-950">{asset.name}</h2>
        <p className="mt-1 text-sm text-slate-600">{asset.assetType} · {asset.category}</p>
        <p className="mt-3 text-xs text-slate-500">
          {asset.assignedUser ? `Assigned to ${asset.assignedUser.name}` : "Unassigned"}
        </p>
        {asset.warrantyExpiration && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><CalendarClock className="h-3.5 w-3.5" /> Warranty to {formatDate(asset.warrantyExpiration)}</p>
        )}
      </Link>
      {canManage && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <Button variant="ghost" className="w-full" onClick={() => onEdit(asset)}><Pencil className="h-4 w-4" /> Edit asset</Button>
        </div>
      )}
    </Card>
  );
}

export function AssetInventoryPage() {
  const { user } = useAuth();
  const notify = useToast();
  const canManage = ["AGENT", "ADMIN"].includes(user?.role);
  const [assets, setAssets] = useState([]);
  const [warrantyAssets, setWarrantyAssets] = useState([]);
  const [filters, setFilters] = useState({ search: "", assetType: "", status: "", assignedUser: "" });
  const [searchValue, setSearchValue] = useState("");
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editorAsset, setEditorAsset] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/assets", { params: { ...filters, page: nextPage, limit: 12 } });
      setAssets(data.data.assets);
      setMeta(data.meta);
      setPage(data.meta.page);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(1); }, [load]);
  useEffect(() => {
    if (!canManage) return undefined;
    let active = true;
    api.get("/assets/warranty-alerts")
      .then(({ data }) => { if (active) setWarrantyAssets(data.data.assets); })
      .catch((requestError) => { if (active) notify(getErrorMessage(requestError), "error"); });
    return () => { active = false; };
  }, [canManage, notify]);

  const applyFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };
  const submitSearch = (event) => {
    event.preventDefault();
    applyFilter("search", searchValue.trim());
  };

  const saveAsset = async (payload) => {
    setSaving(true);
    try {
      if (editorAsset?._id) {
        await api.patch(`/assets/${editorAsset._id}`, payload);
        notify("Asset updated");
      } else {
        await api.post("/assets", payload);
        notify("Asset created");
      }
      setEditorAsset(null);
      await load(1);
      if (canManage) {
        const { data } = await api.get("/assets/warranty-alerts");
        setWarrantyAssets(data.data.assets);
      }
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={canManage ? "IT operations" : "Your equipment"}
        title={canManage ? "Asset inventory" : "My assigned assets"}
        description={canManage ? "Manage equipment, assignments, maintenance, and warranty coverage." : "Review equipment assigned to your account and its related support tickets."}
        action={canManage && <Button onClick={() => setEditorAsset({ ...blankAsset, _id: "" })}><Plus className="h-4 w-4" /> Add asset</Button>}
      />
      {canManage && warrantyAssets.length > 0 && (
        <Card className="mb-5 border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <div className="flex items-center gap-2 font-semibold text-amber-950"><CalendarClock className="h-5 w-5" /> Warranty alerts</div>
          <p className="mt-1 text-xs text-amber-900">{warrantyAssets.length} asset{warrantyAssets.length === 1 ? "" : "s"} expired or expiring within 30 days.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {warrantyAssets.slice(0, 8).map((asset) => (
              <Link key={asset._id} to={`/assets/${asset._id}`} className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-amber-950 hover:border-amber-400">
                {asset.assetTag} · {asset.daysRemaining < 0 ? `Expired ${Math.abs(asset.daysRemaining)}d ago` : `Expires in ${asset.daysRemaining}d`}
              </Link>
            ))}
          </div>
        </Card>
      )}
      <Card className="mb-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <form onSubmit={submitSearch} className="flex flex-1 flex-col gap-2 sm:flex-row">
            <Field label="Search inventory" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Asset tag, name, serial, manufacturer…" className="flex-1" />
            <Button type="submit" className="sm:mt-[1.65rem]">Search</Button>
          </form>
          <div className="grid gap-3 sm:grid-cols-2 lg:w-[min(34rem,55%)]">
            <Field as="select" label="Asset type" value={filters.assetType} onChange={(event) => applyFilter("assetType", event.target.value)}>
              <option value="">All types</option>
              {assetTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </Field>
            <Field as="select" label="Status" value={filters.status} onChange={(event) => applyFilter("status", event.target.value)}>
              <option value="">All statuses</option>
              {assetStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
            </Field>
            {canManage && (
              <Field as="select" label="Assignment" value={filters.assignedUser} onChange={(event) => applyFilter("assignedUser", event.target.value)}>
                <option value="">All assignments</option>
                <option value="unassigned">Unassigned</option>
              </Field>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">{meta.total} {meta.total === 1 ? "asset" : "assets"} found</p>
      </Card>
      {error && <div className="mb-5"><ErrorState message={error} onRetry={() => load(page)} /></div>}
      {loading ? <LoadingState label="Loading asset inventory…" /> : assets.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => <AssetCard key={asset._id} asset={asset} canManage={canManage} onEdit={setEditorAsset} />)}
        </div>
      ) : (
        <Card><EmptyState title={filters.search || filters.status || filters.assetType || filters.assignedUser ? "No matching assets" : "No assets recorded"} description={filters.search || filters.status || filters.assetType || filters.assignedUser ? "Try changing the search or filters." : canManage ? "Assets appear here after your team creates inventory records. No sample inventory is added." : "No assets are currently assigned to your account."} /></Card>
      )}
      <div className="mt-5 flex items-center justify-between">
        <p className="text-xs text-slate-500">Page {meta.page || 1} of {Math.max(1, meta.pages || 1)}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={loading || page <= 1} onClick={() => load(page - 1)}><ArrowLeft className="h-4 w-4" /> Previous</Button>
          <Button variant="secondary" disabled={loading || page >= meta.pages} onClick={() => load(page + 1)}>Next <ArrowRight className="h-4 w-4" /></Button>
        </div>
      </div>
      {editorAsset && (
        <Modal title={editorAsset._id ? "Edit asset" : "Add asset"} onClose={() => setEditorAsset(null)} maxWidth="max-w-3xl" disableClose={saving}>
          <AssetForm
            key={editorAsset._id || "new"}
            initial={editorAsset}
            editing={Boolean(editorAsset._id)}
            saving={saving}
            onSubmit={saveAsset}
          />
        </Modal>
      )}
    </>
  );
}

export function AssetDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const notify = useToast();
  const canManage = ["AGENT", "ADMIN"].includes(user?.role);
  const [asset, setAsset] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [history, setHistory] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [maintenanceType, setMaintenanceType] = useState("");
  const [maintenanceNotes, setMaintenanceNotes] = useState("");
  const [maintenanceDate, setMaintenanceDate] = useState("");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const requests = [
        api.get(`/assets/${id}`),
        canManage ? api.get(`/assets/${id}/history`, { params: { limit: 50 } }) : Promise.resolve(null),
        canManage ? api.get("/assets/assignees") : Promise.resolve(null),
      ];
      const [assetResponse, historyResponse, assigneeResponse] = await Promise.all(requests);
      const loaded = assetResponse.data.data.asset;
      setAsset(loaded);
      setTickets(assetResponse.data.data.tickets || []);
      setSelectedAssignee(loaded.assignedUser?._id || "");
      if (historyResponse) setHistory(historyResponse.data.data.history);
      if (assigneeResponse) setAssignees(assigneeResponse.data.data.users);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id, canManage]);
  useEffect(() => { load(); }, [load]);

  const updateAsset = async (payload) => {
    setSaving(true);
    try {
      await api.patch(`/assets/${id}`, payload);
      setEditing(false);
      notify("Asset updated");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const assign = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.patch(`/assets/${id}/assignment`, { assignedUser: selectedAssignee || null });
      notify(selectedAssignee ? "Asset assigned" : "Asset unassigned");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  const addMaintenance = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/assets/${id}/maintenance`, {
        maintenanceType,
        notes: maintenanceNotes,
        maintenanceDate: maintenanceDate || undefined,
      });
      setMaintenanceType("");
      setMaintenanceNotes("");
      setMaintenanceDate("");
      notify("Maintenance record added");
      await load();
    } catch (requestError) {
      notify(getErrorMessage(requestError), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading asset details…" />;
  if (error || !asset) return <ErrorState message={error || "Asset not found"} onRetry={load} />;

  const warrantyRemaining = asset.warrantyExpiration
    ? Math.ceil((new Date(asset.warrantyExpiration).getTime() - Date.now()) / 86400000)
    : null;
  const ticketBase = user?.role === "ADMIN" ? "/admin/tickets" : user?.role === "AGENT" ? "/agent/tickets" : "/app/tickets";
  return (
    <>
      <Link to="/assets" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-4 w-4" /> Asset inventory</Link>
      <PageHeader
        eyebrow={`${asset.assetTag} · ${asset.assetType}`}
        title={asset.name}
        description={`${asset.category}${asset.manufacturer ? ` · ${asset.manufacturer}` : ""}${asset.model ? ` ${asset.model}` : ""}`}
        action={canManage && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit asset</Button>}
      />
      {editing && (
        <Modal title="Edit asset" onClose={() => setEditing(false)} maxWidth="max-w-3xl" disableClose={saving}>
          <AssetForm key={asset._id} initial={asset} editing saving={saving} onSubmit={updateAsset} />
        </Modal>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
        <div className="space-y-5">
          <Card className="p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-navy-950">Asset details</h2>
              <AssetStatus status={asset.status} />
            </div>
            <dl className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {[
                ["Asset tag", asset.assetTag],
                ["Serial number", asset.serialNumber || "Not recorded"],
                ["Manufacturer", asset.manufacturer || "Not recorded"],
                ["Model", asset.model || "Not recorded"],
                ["Purchase date", asset.purchaseDate ? formatDate(asset.purchaseDate) : "Not recorded"],
                ["Assigned to", asset.assignedUser?.name || "Unassigned"],
                ["Warranty expiration", asset.warrantyExpiration ? formatDate(asset.warrantyExpiration) : "Not recorded"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-medium text-slate-500">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-medium text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            {warrantyRemaining !== null && (
              <p className={`mt-5 rounded-lg px-3 py-2 text-xs font-medium ${warrantyRemaining < 0 ? "bg-red-50 text-red-700" : warrantyRemaining <= 30 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
                {warrantyRemaining < 0 ? `Warranty expired ${Math.abs(warrantyRemaining)} days ago.` : `Warranty expires in ${warrantyRemaining} days.`}
              </p>
            )}
          </Card>
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Related service tickets</h2></div>
            {tickets.length ? (
              <ul className="mt-3 divide-y divide-slate-100">
                {tickets.map((ticket) => (
                  <li key={ticket._id}>
                    <Link to={`${ticketBase}/${ticket._id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:text-brand-700">
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{ticket.ticketNumber} · {ticket.title}</span><span className="mt-1 block text-xs text-slate-500">{formatDate(ticket.createdAt)} · {ticket.priority}</span></span>
                      <span className="text-xs text-slate-600">{ticket.status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-slate-500">No service tickets are linked to this asset.</p>}
          </Card>
          {canManage && (
            <Card className="p-5 sm:p-6">
              <div className="flex items-center gap-2"><Wrench className="h-5 w-5 text-brand-600" /><h2 className="font-semibold text-navy-950">Log maintenance</h2></div>
              <form onSubmit={addMaintenance} className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Maintenance type" value={maintenanceType} onChange={(event) => setMaintenanceType(event.target.value)} minLength={3} maxLength={120} placeholder="e.g. Battery replacement" required />
                  <Field type="date" label="Maintenance date" value={maintenanceDate} onChange={(event) => setMaintenanceDate(event.target.value)} />
                </div>
                <Field as="textarea" label="Notes" value={maintenanceNotes} onChange={(event) => setMaintenanceNotes(event.target.value)} minLength={3} maxLength={2000} required />
                <div className="flex justify-end"><Button type="submit" loading={saving} disabled={saving}>Add record</Button></div>
              </form>
            </Card>
          )}
          {canManage && (
            <Card className="p-5 sm:p-6">
              <h2 className="font-semibold text-navy-950">Asset history</h2>
              {history.length ? (
                <ol className="mt-4 space-y-4">
                  {history.map((entry) => (
                    <li key={entry._id} className="border-l-2 border-blue-100 pl-4">
                      <p className="text-sm font-semibold text-navy-950">{entry.action === "maintenance_logged" ? entry.maintenanceType : entry.action.replaceAll("_", " ")}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{entry.details || entry.changes?.map((change) => `${change.field}: ${change.from || "—"} → ${change.to || "—"}`).join(" · ")}</p>
                      <p className="mt-1 text-xs text-slate-400">{entry.actor?.name || "Support staff"} · {formatDate(entry.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-3 text-sm text-slate-500">No asset history recorded yet.</p>}
            </Card>
          )}
        </div>
        {canManage && (
          <Card className="p-5">
            <h2 className="font-semibold text-navy-950">Assignment</h2>
            <p className="mt-1 text-xs text-slate-500">Assign this asset to an existing account or return it to inventory.</p>
            <form onSubmit={assign} className="mt-4 space-y-4">
              <Field as="select" label="Assigned user" value={selectedAssignee} onChange={(event) => setSelectedAssignee(event.target.value)}>
                <option value="">Unassigned</option>
                {assignees.map((person) => <option key={person._id} value={person._id}>{person.name} · {person.role}</option>)}
              </Field>
              <Button type="submit" loading={saving} disabled={saving || ["Retired", "Lost", "In Maintenance"].includes(asset.status)} className="w-full">
                {selectedAssignee ? "Save assignment" : "Unassign asset"}
              </Button>
              {["Retired", "Lost", "In Maintenance"].includes(asset.status) && <p className="text-xs text-amber-800">Assets in this status cannot be assigned.</p>}
            </form>
            <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-400">Created {formatDate(asset.createdAt)} · Updated {formatDate(asset.updatedAt)}</p>
          </Card>
        )}
      </div>
    </>
  );
}
